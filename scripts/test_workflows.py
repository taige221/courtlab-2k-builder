"""Browser and local-service regressions. Run with python -m unittest scripts.test_workflows."""
import threading
import time
import unittest
from collections import deque
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

import server


class WorkflowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        service = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.url = f"http://127.0.0.1:{service.server_port}"
        threading.Thread(target=service.serve_forever, daemon=True).start()
        cls.addClassCleanup(service.server_close)
        cls.addClassCleanup(service.shutdown)
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch(headless=False)
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)

    def test_offline_scan_preserves_edits_through_type_merge(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri())
        expect(page.locator("#workspace")).to_be_visible()
        # An offline rescan must complete in a worker, even without a static server.
        page.evaluate("() => { BuildEngine.scan = () => { throw Error('main-thread scan'); }; }")
        page.select_option("#position", "C")
        page.select_option("#height", "82")
        expect(page.locator("#body-summary")).to_contain_text("C · 6′10″")
        page.select_option("#span", "85")
        expect(page.locator("#body-summary")).to_contain_text("7′1″")

        def select_type(number):
            page.locator("#tab-types").click()
            page.locator("#type-picker > summary").click()
            page.locator(f'[data-type="{number}"]').click()
            page.locator("#tab-editor").click()

        def set_budget(amount):
            field = page.locator("#breaker-budget")
            field.fill(str(amount))
            field.press("Enter")

        select_type(12)
        set_budget(41)
        page.locator('[data-base-step="1"]:enabled').first.click()
        ratings = page.locator("[data-number]")
        saved_ratings = ratings.evaluate_all("inputs => inputs.map(input => input.value)")
        step = page.locator('[data-step="1"]:enabled').first
        step.click()
        boosted_attr = step.get_attribute("data-attr")
        lock = page.locator('[data-lock="0"]')
        lock.click()
        select_type(13)
        set_budget(17)
        page.select_option("#height", "83")
        expect(page.locator(".type-monogram")).to_have_text("T12")
        expect(page.locator("#breaker-budget")).to_have_value("17")
        set_budget(19)
        select_type(0)
        select_type(12)
        expect(page.locator("#breaker-budget")).to_have_value("19")
        select_type(0)
        page.locator("#weight").fill("216")
        page.locator("#weight").press("Tab")
        expect(page.locator("#body-summary")).to_contain_text("216 lb")
        select_type(12)
        expect(page.locator("#breaker-budget")).to_have_value("19")
        set_budget(23)
        page.select_option("#height", "82")
        expect(page.locator(".type-monogram")).to_have_text("T13")
        expect(page.locator("#breaker-budget")).to_have_value("23")
        select_type(12)
        expect(page.locator("#breaker-budget")).to_have_value("41")
        expect(lock).to_have_attribute("aria-pressed", "true")
        self.assertEqual(ratings.evaluate_all("inputs => inputs.map(input => input.value)"), saved_ratings)
        expect(page.locator(f'[data-step="1"][data-attr="{boosted_attr}"]')).to_have_attribute("aria-pressed", "true")

    def test_compact_breaker_ranking(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri())
        rows = page.locator("#weight-ranking li")
        for width, height, row_count in ((1366, 768, 7), (390, 844, 11), (320, 568, 11)):
            page.set_viewport_size({"width": width, "height": height})
            page.locator("#tab-types").click()
            expect(rows).to_have_count(21)
            bounds = rows.evaluate_all("""rows => ({
                lines: new Set(rows.map(row => row.offsetTop)).size,
                top: rows[0].getBoundingClientRect().top,
                headerBottom: document.querySelector(".body-section").getBoundingClientRect().bottom,
                bottom: rows.at(-1).getBoundingClientRect().bottom,
                width: document.documentElement.scrollWidth
            })""")
            self.assertEqual(bounds["lines"], row_count)
            self.assertGreaterEqual(bounds["top"], bounds["headerBottom"] - 1)
            self.assertLessEqual(bounds["bottom"], height)
            self.assertLessEqual(bounds["width"], width)

        def check_gains():
            data = rows.evaluate_all("""rows => rows.map(row => ({
                gain: Number(row.querySelector(".rank-gain").textContent),
                fill: parseFloat(row.querySelector(".gain-track i").style.width),
                best: row.classList.contains("best-gain")
            }))""")
            gains = [row["gain"] for row in data]
            self.assertEqual(gains, sorted(gains))
            for row in data:
                self.assertAlmostEqual(row["fill"], 100 * row["gain"] / max(gains), places=3)
                self.assertEqual(row["best"], row["gain"] == max(gains))

        check_gains()
        expect(rows.last.locator(".rank-name")).to_have_text("原地扣篮")
        expect(rows.last.locator(".rank-gain")).to_have_text("+14")
        page.get_by_text("当前分配", exact=True).click()
        check_gains()
        page.locator("#tab-editor").click()
        page.locator('[data-attr="3"][data-step="1"]').click()
        page.locator("#tab-types").click()
        standing = rows.filter(has=page.get_by_text("原地扣篮", exact=True))
        expect(standing.locator(".rank-gain")).to_have_text("+12")
        expect(standing.locator(".rank-next")).to_have_text("39 → 51")
        check_gains()

    def test_busy_remaining_request_recovers(self):
        page = self.page

        def remaining(response):
            return response.url.endswith("/api/remaining")

        with server.remaining_slots, server.remaining_slots:
            with page.expect_response(lambda r: remaining(r) and r.status == 429):
                page.goto(self.url)
                page.locator("#tab-editor").click()
        with page.expect_response(lambda r: remaining(r) and r.status == 200) as recovered:
            page.locator("#tab-types").click()
            page.locator("#tab-editor").click()
        self.assertIn("upper", recovered.value.json())
        expect(page.locator("#remaining-detail")).not_to_contain_text("精算")

    def open_offline_with_paused_scans(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri())
        expect(page.locator("#workspace")).to_be_visible()
        # Control when the real worker receives its input, independent of machine speed.
        page.evaluate("""() => {
            window.scanRequests = [];
            window.Worker = class extends Worker {
                postMessage(data) {
                    this.request = {resume: () => super.postMessage(data), terminated: false};
                    window.scanRequests.push(this.request);
                }
                terminate() { this.request.terminated = true; super.terminate(); }
            };
        }""")

    def test_reverting_body_cancels_inflight_scan(self):
        self.open_offline_with_paused_scans()
        page = self.page
        original = page.locator("#body-summary").text_content()
        page.select_option("#span", "81")
        page.wait_for_function("window.scanRequests.length === 1")
        page.select_option("#span", "80")
        self.assertTrue(page.evaluate("window.scanRequests[0].terminated"))
        expect(page.locator("#workspace")).to_have_attribute("aria-busy", "false")
        expect(page.locator("#body-summary")).to_have_text(original)

    def test_weight_blur_reuses_inflight_scan(self):
        self.open_offline_with_paused_scans()
        page = self.page
        weight = page.locator("#weight")
        weight.fill("216")
        page.wait_for_function("window.scanRequests.length === 1")
        weight.press("Tab")
        self.assertFalse(page.evaluate("window.scanRequests[0].terminated"))
        page.evaluate("window.scanRequests[0].resume()")
        expect(page.locator("#body-summary")).to_contain_text("216 lb")
        self.assertEqual(page.evaluate("window.scanRequests.length"), 1)

    def start_editor_weight_scan(self):
        self.open_offline_with_paused_scans()
        page = self.page
        page.locator("#tab-editor").click()
        weight = page.locator("#weight")
        weight.fill("216")
        weight.press("Tab")
        page.wait_for_function("window.scanRequests.length === 1")

    def finish_weight_scan(self):
        self.page.evaluate("window.scanRequests[0].resume()")
        expect(self.page.locator("#body-summary")).to_contain_text("216 lb")

    def test_scan_between_rating_keystrokes(self):
        self.start_editor_weight_scan()
        page = self.page
        layup = page.locator('[data-number="1"]')
        layup.select_text()
        page.keyboard.press("5")
        self.finish_weight_scan()
        expect(layup).to_be_focused()
        expect(layup).to_have_value("5")
        expect(page.locator('[data-result="1"] span')).to_have_text("53")

        page.keyboard.press("5")
        page.keyboard.press("Enter")
        expect(page.locator('[data-result="1"] span')).to_have_text("55")
        for index in (5, 6):
            expect(page.locator(f'[data-result="{index}"] span')).to_have_text("93")

    def test_scan_during_native_slider_drag(self):
        self.page.set_viewport_size({"width": 1280, "height": 950})
        self.start_editor_weight_scan()
        page = self.page
        slider = page.locator('[data-slider="1"]')
        slider.scroll_into_view_if_needed()

        def move_to(fraction):
            box = slider.bounding_box()
            page.mouse.move(box["x"] + box["width"] * fraction, box["y"] + box["height"] / 2)

        move_to(0.38)
        page.mouse.down()
        move_to(0.54)
        midpoint = int(slider.input_value())
        self.assertTrue(60 < midpoint < 70, midpoint)
        self.finish_weight_scan()
        expect(slider).to_have_value(str(midpoint))
        move_to(0.74)
        end = int(slider.input_value())
        self.assertTrue(75 < end < 85, end)
        page.mouse.up()
        expect(page.locator('[data-result="1"] span')).to_have_text(str(end))

    def test_scan_preserves_budget_draft_until_blur(self):
        self.open_offline_with_paused_scans()
        page = self.page
        page.locator("#tab-editor").click()
        owner = page.locator(".type-monogram").inner_text()
        field = page.locator("#breaker-budget")
        field.fill("37")
        field.press("Enter")
        page.locator('[data-step="1"]:enabled').first.click()
        page.select_option("#span", "81")
        page.wait_for_function("window.scanRequests.length === 1")
        field.fill("46")
        page.evaluate("window.scanRequests[0].resume()")
        expect(page.locator("#body-summary")).to_contain_text("6′9″")
        expect(field).to_have_value("46")
        expect(field).to_be_focused()
        used = int(page.locator("#breaker-used").inner_text())
        expect(page.locator("#breaker-left")).to_have_text(str(37 - used))
        field.press("Tab")
        expect(page.locator("#breaker-left")).to_have_text(str(46 - used))
        page.locator("#tab-types").click()
        page.locator("#type-picker > summary").click()
        page.locator('[data-type="0"]').click()
        page.locator("#type-picker > summary").click()
        page.locator(f'[data-type="{owner[1:]}"]').click()
        page.locator("#tab-editor").click()
        expect(field).to_have_value("46")

        page.select_option("#position", "C")
        page.wait_for_function("window.scanRequests.length === 2")
        field.fill("55")
        page.evaluate("window.scanRequests[1].resume()")
        expect(page.locator("#body-summary")).to_contain_text("C ·")
        expect(field).to_have_value("28")
        expect(page.locator("#breaker-left")).to_have_text("28")

    def test_retry_preserves_previous_job_until_expiry(self):
        api = self.page.request
        payload = {"body": {"position": "SG", "height": 77, "weight": 215, "span": 80},
                   "type": 0, "mode": "maxAny", "seed": [25] * 21}

        def start():
            return api.post(self.url + "/api/optimize", data=payload).json()["job"]

        def poll(jid):
            return api.get(self.url + "/api/jobs/" + jid)

        with (patch.object(server, "jobs", {}), patch.object(server, "by_problem", {}),
              patch.object(server, "superseded_jobs", deque()), patch.object(server.executor, "submit") as submit):
            first = start()
            self.assertEqual(start(), first)
            # End the real solver at its time limit without waiting for a 30-second job.
            run, jid, problem, seed, _ = submit.call_args.args
            run(jid, problem, seed, 0)
            result = poll(first).json()
            self.assertTrue(result["done"])
            self.assertFalse(result["certified"])
            second = start()
            self.assertNotEqual(first, second)
            self.assertEqual(poll(first).json(), result)
            with server.mutex:
                server.prune_superseded_jobs(time.monotonic() + server.RESULT_RETENTION_SECONDS)
            self.assertEqual(poll(first).status, 404)
            self.assertEqual(poll(second).status, 200)
