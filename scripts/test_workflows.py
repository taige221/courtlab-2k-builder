"""Browser and local-service regressions. Run with python -m unittest scripts.test_workflows."""
import hashlib
import struct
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

    def check_center(self, count):
        body, owner, badges, base = {
            3: ("6′10″ / 237 lb / 7′4″", "T13", 29, [75,50,68,63,50,70,80,57,87,52,41,77,41,47,92,90,98,71,63,85,83]),
            4: ("6′10″ / 235 lb / 7′4″", "T13", 29, [75,50,68,63,50,70,80,59,87,52,45,77,45,47,92,90,97,75,71,85,83]),
            7: ("7′0″ / 234 lb / 7′5″", "T11", 34, [85,60,73,90,65,70,80,59,87,52,32,77,42,37,92,90,94,72,62,85,83]),
        }[count]
        self.check_center_allocation(count, base, badges, body, owner)

    def check_center_allocation(self, count, base, badges, body="7′0″ / 234 lb / 7′5″", owner="T11",
                                passing=89):
        final = base.copy()
        final[6], final[8], final[16] = 80, passing, 99
        if passing == 89:
            final[14] = 93
        fixed = [8, 14] if passing == 89 else []
        boards = 99 - base[16]
        steps = [6] * (count - len(fixed) - boards) + fixed + [16] * boards
        self.check_loaded_center(body, owner, base, final, steps, badges, budget=28)

    def check_loaded_center(self, body, owner, base, final, steps, badges, budget):
        page = self.page
        expect(page.locator("#editor-view")).to_be_visible()
        expect(page.locator("#body-summary")).to_have_text(f"C · {body}")
        expect(page.locator(".type-monogram")).to_have_text(owner)
        expect(page.locator("#type-status")).to_have_text("类型成立")
        expect(page.locator("#breaker-budget")).to_have_value(str(budget))
        expect(page.locator("#breaker-used")).to_have_text(str(len(steps)))
        expect(page.locator("#breaker-left")).to_have_text(str(budget - len(steps)))
        self.assertEqual(page.locator("[data-number]").evaluate_all("a => a.map(n => n.valueAsNumber)"), base)
        self.assertEqual(page.locator("[data-result] b").all_text_contents(), list(map(str, final)))
        pressed = page.locator('[data-step][aria-pressed="true"]').evaluate_all(
            "buttons => buttons.map(b => Number(b.dataset.attr))"
        )
        self.assertEqual(pressed, steps)
        expect(page.locator("#badge-details .badge-title b")).to_have_text(f"{badges} / 53")

    def test_ten_breaker_presets(self):
        page = self.page
        variants = [
            ("ten-balanced", "T1", "均衡版 双板 91", "7′0″ / 234 lb / 7′5″", 34,
             [94,75,87,90,91,75,80,63,77,67,61,66,33,25,74,91,91,63,60,85,83],
             [11,11,11,14,14,14,14,14,17,17], {11: 79, 14: 93, 17: 71}),
            ("ten-finish", "T1", "终结版 近投 96", "7′0″ / 234 lb / 7′5″", 34,
             [94,70,87,90,91,75,80,59,77,67,61,65,41,25,74,90,90,71,60,85,83],
             [0,0,11,11,11,14,14,14,14,14], {0: 96, 11: 78, 14: 93}),
            ("ten-rebound", "T1", "篮板版 双板 93", "7′0″ / 234 lb / 7′5″", 34,
             [94,70,87,90,91,75,80,87,77,61,61,69,31,25,67,93,93,58,60,85,83],
             [11,11,14,14,14,14,14,17,17,17], {11: 77, 14: 90, 17: 71}),
            ("ten-post", "T11", "背控进阶", "7′0″ / 234 lb / 7′5″", 33,
             [86,63,83,90,83,70,80,55,77,43,31,77,41,38,93,86,94,71,60,85,83],
             [0,0,2,2,4,4,4,15], {0: 90, 2: 87, 4: 90, 15: 87}),
            ("ten-three", "T5", "原生三分 82", "7′0″ / 231 lb / 7′4″", 33,
             [90,67,87,90,90,72,82,59,77,47,25,77,30,38,93,86,94,54,36,85,83],
             [15,17,17,17,17,18,18,18], {15: 87, 17: 71, 18: 60}),
            ("ten-close", "T1", "近投 94", "7′0″ / 231 lb / 7′4″", 34,
             [94,70,87,90,91,75,82,62,77,67,62,69,33,25,74,86,94,63,61,85,83],
             [11,11,14,14,14,14,14,15,17,17], {11: 77, 14: 93, 15: 87, 17: 71}),
        ]
        for key, owner, name, body, badges, base, steps, changes in variants:
            with self.subTest(link=key):
                page.goto(self.url + "/?build=" + key)
                final = [changes.get(i, x) for i, x in enumerate(base)]
                self.check_loaded_center(body, owner, base, final, steps, badges, budget=10)
                expect(page.locator('[data-preset-group="ten"]')).to_have_attribute("aria-pressed", "true")
        page.set_viewport_size({"width": 320, "height": 680})
        for key, owner, name, body, badges, base, steps, changes in variants:
            with self.subTest(button=key):
                page.locator("#open-library").click()
                page.locator('[data-preset-group="77"]').click()
                expect(page.locator("#ten-preset-note")).to_be_hidden()
                page.get_by_role("button", name="10 枚内", exact=True).click()
                expect(page.locator("#ten-preset-note")).to_be_visible()
                buttons = page.locator("#preset-builds .load-build")
                expect(buttons).to_have_count(len(variants))
                button = buttons.filter(has_text=name)
                expect(button).to_contain_text(f"余 {10 - len(steps)} 枚")
                button.click()
                expect(page.locator("#build-library")).not_to_be_visible()
                final = [changes.get(i, x) for i, x in enumerate(base)]
                self.check_loaded_center(body, owner, base, final, steps, badges, budget=10)

    def test_finishing_presets(self):
        page = self.page
        variants = [
            ("center-7-drive", "突扣增强", 7, 32, [85,60,80,90,60,70,80,55,87,52,31,77,41,37,92,90,94,71,60,85,83]),
            ("center-7-close", "近投增强", 7, 34, [86,61,73,90,65,70,80,57,87,52,31,77,41,37,92,90,94,71,62,85,83]),
            ("center-9-paint", "篮下强化", 9, 34, [90,65,75,90,65,61,71,60,87,52,31,77,41,37,92,90,94,71,62,85,83]),
            ("center-9-drive", "省帽突扣", 9, 31, [85,67,87,90,60,61,71,49,87,52,31,77,41,37,92,90,94,71,57,85,83]),
            ("center-10-drive", "突扣强化", 10, 31, [85,67,87,90,60,55,65,65,87,52,32,77,42,38,92,90,94,72,62,85,83]),
            ("center-11", "全能终结", 11, 32, [90,67,87,90,65,50,59,51,87,52,31,77,41,37,92,90,94,71,62,85,83]),
        ]
        for key, _, count, badges, base in variants:
            with self.subTest(link=key):
                page.goto(self.url + "/?build=" + key)
                self.check_center_allocation(count, base, badges)
        page.set_viewport_size({"width": 375, "height": 740})
        for _, name, count, badges, base in variants:
            with self.subTest(button=name):
                page.locator("#open-library").click()
                button = page.locator("#preset-builds .load-build").filter(has_text=name)
                expect(button).to_contain_text(f"{count} 枚破帽")
                for label, index in (("近投", 0), ("突扣", 2), ("原扣", 3), ("敏捷", 18)):
                    expect(button).to_contain_text(f"{label} {base[index]}")
                button.click()
                expect(page.locator("#build-library")).not_to_be_visible()
                self.check_center_allocation(count, base, badges)

    def test_pass77_presets(self):
        page = self.page
        variants = [
            ("pass77-1", 1, 28, [75,50,68,65,50,70,80,57,77,52,41,77,41,48,93,90,98,71,70,85,83]),
            ("pass77-2", 2, 28, [75,50,70,65,50,70,80,61,77,52,46,77,46,48,93,90,97,76,71,85,83]),
            ("pass77-balanced", 4, 33, [85,60,73,90,65,70,80,59,77,48,32,77,42,38,93,90,95,72,62,85,83]),
            ("pass77-drive80", 4, 31, [85,60,80,90,60,70,80,55,77,48,31,77,41,38,93,90,95,71,60,85,83]),
            ("pass77-close86", 4, 33, [86,61,73,90,65,70,80,57,77,48,31,77,41,38,93,90,95,71,62,85,83]),
            ("pass77-paint", 5, 33, [90,65,75,90,65,70,80,60,77,45,31,77,41,38,93,90,94,71,62,85,83]),
            ("pass77-drive87", 6, 30, [85,67,87,90,60,66,76,52,77,52,31,77,41,38,93,90,94,71,59,85,83]),
            ("pass77-fast87", 7, 31, [85,67,87,90,60,61,71,71,77,52,32,77,42,38,93,90,94,72,62,85,83]),
            ("pass77-all", 8, 32, [90,67,87,90,65,55,65,58,77,52,31,77,41,38,93,90,94,71,62,85,83]),
        ]
        def check(count, badges, base):
            if count <= 2:
                weight = 237 if count == 1 else 235
                self.check_center_allocation(count, base, badges, f"6′10″ / {weight} lb / 7′4″", "T13", 77)
            else:
                self.check_center_allocation(count, base, badges, passing=77)

        for key, count, badges, base in variants:
            with self.subTest(link=key):
                page.goto(self.url + "/?build=" + key)
                check(count, badges, base)
        page.set_viewport_size({"width": 320, "height": 640})
        for index, (key, count, badges, base) in enumerate(variants):
            with self.subTest(preset=key):
                page.locator("#open-library").click()
                expect(page.locator('[data-preset-pass="77"]')).to_have_attribute("aria-pressed", "true")
                buttons = page.locator("#preset-builds .load-build")
                expect(buttons).to_have_count(9)
                expect(buttons.nth(index)).to_contain_text(f"{count} 枚破帽")
                buttons.nth(index).click()
                expect(page.locator("#build-library")).not_to_be_visible()
                check(count, badges, base)

    def test_low_handle_presets(self):
        page = self.page
        variants = [
            ("low-4", "篮下省帽", 4, 33, [90,65,75,90,65,70,80,65,77,42,32,77,42,38,90,90,95,72,62,85,83]),
            ("low-5", "极限省帽", 5, 33, [90,67,87,90,65,70,80,59,77,47,31,77,41,38,88,90,94,71,62,85,83]),
            ("low-6", "高性价比", 6, 33, [90,67,87,90,65,66,76,58,77,47,31,77,41,37,90,90,94,71,62,85,83]),
            ("low-7", "推荐均衡", 7, 33, [90,67,87,90,65,61,71,85,77,47,32,77,42,38,90,90,94,72,62,85,83]),
            ("low-rebound", "双板强化", 8, 32, [90,67,87,90,65,55,65,59,77,47,32,77,42,38,90,93,94,72,62,85,83]),
            ("low-dunk", "原扣强化", 8, 32, [90,67,87,93,65,55,65,66,77,47,32,77,42,38,90,90,94,72,62,85,83]),
            ("low-rim", "保留护框", 8, 32, [90,67,87,90,65,55,65,75,77,47,31,77,41,38,93,90,94,71,62,85,83]),
            ("low-light", "轻度调整", 8, 33, [90,67,87,90,65,55,65,59,77,47,32,80,42,38,92,90,94,72,62,85,83]),
            ("low-defense", "内防强化", 8, 34, [90,70,87,90,65,55,65,70,77,47,32,82,42,38,90,90,94,72,62,85,83]),
            ("low-layup", "突破强化", 8, 33, [90,83,87,90,65,55,65,61,77,47,32,77,42,38,90,90,94,72,62,85,83]),
            ("low-post", "背身强化", 8, 32, [90,67,87,90,80,55,65,59,77,47,31,77,41,38,90,90,94,71,62,85,83]),
            ("low-steal", "抢断强化", 8, 33, [90,67,87,90,65,55,65,69,77,47,31,77,41,60,90,90,94,71,62,85,83]),
            ("low-mid", "投射强化", 8, 33, [90,67,87,90,65,70,65,71,77,47,31,77,41,38,90,90,94,71,62,85,83]),
        ]

        for key, _, count, badges, base in variants:
            with self.subTest(link=key):
                page.goto(self.url + "/?build=" + key)
                owner = "T5" if key == "low-post" else "T11"
                self.check_center_allocation(count, base, badges, owner=owner, passing=77)

        page.set_viewport_size({"width": 320, "height": 640})
        for key, name, count, badges, base in variants:
            with self.subTest(preset=key):
                page.locator("#open-library").click()
                expect(page.get_by_role("button", name="低控球", exact=True)).to_have_attribute("aria-pressed", "true")
                buttons = page.locator("#preset-builds .load-build")
                expect(buttons).to_have_count(len(variants))
                button = buttons.filter(has_text=name)
                for text in (f"{count} 枚破帽", f"盖帽 {base[14]}", f"控球 {base[9]}"):
                    expect(button).to_contain_text(text)
                button.click()
                expect(page.locator("#build-library")).not_to_be_visible()
                owner = "T5" if key == "low-post" else "T11"
                self.check_center_allocation(count, base, badges, owner=owner, passing=77)

    def test_pass_group_switch_preserves_edits_and_saved_build(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri() + "?build=center-7")
        self.check_center(7)
        page.locator('[data-number="7"]').fill("58")
        page.locator("#open-library").click()
        expect(page.locator('[data-preset-pass="89"]')).to_have_attribute("aria-pressed", "true")
        page.locator("#build-name").fill("我的传球")
        page.locator("#save-build button").click()
        page.get_by_role("button", name="低控球", exact=True).click()
        expect(page.locator("#preset-builds li")).to_have_count(13)
        page.locator('[data-preset-pass="77"]').click()
        expect(page.locator("#preset-builds .load-build").last).to_contain_text("8 枚破帽")
        page.locator("#close-library").click()
        expect(page.locator('[data-number="7"]')).to_have_value("58")
        expect(page.locator('[data-result="8"] b')).to_have_text("89")
        page.locator("#open-library").click()
        page.locator("#preset-builds .load-build").last.click()
        expect(page.locator('[data-result="8"] b')).to_have_text("77")
        page.locator("#open-library").click()
        page.locator('[data-preset-pass="89"]').click()
        expect(page.locator("#preset-builds .load-build").last).to_contain_text("11 枚破帽")
        page.locator("#saved-builds .load-build").click()
        expect(page.locator('[data-number="7"]')).to_have_value("58")
        expect(page.locator('[data-result="8"] b')).to_have_text("89")

    def test_center_presets_and_pending_scan(self):
        page = self.page
        page.goto(self.url + "/?build=center-4")
        self.check_center(4)
        page.goto(self.url + "/?build=center-7")
        self.check_center(7)
        self.open_offline_with_paused_scans()
        page.select_option("#span", "81")
        page.wait_for_function("window.scanRequests.length === 1")
        page.evaluate("() => { window.Worker = window.originalWorker; }")
        for index, count in enumerate((3, 4, 7, 3)):
            page.locator("#open-library").click()
            if index == 0:
                expect(page.locator('[data-preset-pass="77"]')).to_have_attribute("aria-pressed", "true")
                page.locator('[data-preset-pass="89"]').click()
            height = "7′0″" if count == 7 else "6′10″"
            page.get_by_role("button", name=f"{height} 中锋 · {count} 枚破帽").click()
            expect(page.locator("#build-library")).not_to_be_visible()
            self.check_center(count)
        self.assertTrue(page.evaluate("window.scanRequests[0].terminated"))

    def open_share_preview(self):
        self.page.locator("#open-share").click()
        preview = self.page.locator("#share-preview")
        # Chromium may defer the canvas PNG encoder until the browser is idle.
        expect(preview).to_be_visible(timeout=15000)
        return preview

    def track_canvas_text(self):
        self.page.evaluate("""() => {
            const paint = CanvasRenderingContext2D.prototype.fillText;
            window.painted = [];
            CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
                painted.push(String(text));
                return paint.call(this, text, ...args);
            };
        }""")

    def test_share_card_distinguishes_same_name_and_uses_actual_type(self):
        page = self.page

        def check_card(actual):
            page.evaluate("painted.length = 0")
            preview = self.open_share_preview()
            self.assertTrue(preview.get_attribute("alt").startswith(actual + " "))
            self.assertIn(f"-{actual}-", page.locator("#save-share").get_attribute("download"))
            self.assertTrue(any(t.startswith(actual + " ") for t in page.evaluate("painted")))
            page.keyboard.press("Escape")

        for preset, target in (("ten-close", "T1"), ("ten-three", "T5")):
            page.goto((server.ROOT / "index.html").as_uri() + "?build=" + preset)
            expect(page.locator(".type-monogram")).to_have_text(target)
            expect(page.locator(".detail-head h2")).to_have_text("原地扣篮 · 力量")
            self.track_canvas_text()
            check_card(target)
        # Editing the T5 preset can change its actual type without changing the target.
        page.locator('[data-number="6"]').fill("25")
        page.keyboard.press("Enter")
        expect(page.locator(".type-monogram")).to_have_text("T5")
        expect(page.locator("#type-status")).to_have_text("当前 T2")
        check_card("T2")

    def test_share_card_matches_current_build_and_exports_one_png(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri() + "?build=center-7")
        self.check_center(7)
        # Avoid changing the system clipboard. Compare all three outputs byte for byte.
        page.evaluate("""() => {
            window.pngHash = async blob => {
                const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
                return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
            };
            Object.defineProperty(navigator, "clipboard", {value: {
                async write([item]) {
                    window.copied = await pngHash(await item.getType("image/png"));
                }
            }});
        }""")
        preview = self.open_share_preview()
        description = preview.get_attribute("alt")
        for text in ("99", "34", "7 / 28"):
            self.assertIn(text, description)
        preview_hash = preview.evaluate("async img => pngHash(await (await fetch(img.src)).blob())")
        page.locator("#copy-share").click()
        page.wait_for_function("window.copied")
        self.assertEqual(page.evaluate("window.copied"), preview_hash)
        with page.expect_download() as saved:
            page.locator("#save-share").click()
        png = saved.value.path().read_bytes()
        self.assertEqual(png[:8], b"\x89PNG\r\n\x1a\n")
        width, height = struct.unpack(">II", png[16:24])
        self.assertGreaterEqual(width, 1080)
        self.assertGreater(height, width)
        self.assertEqual(hashlib.sha256(png).hexdigest(), preview_hash)
        page.keyboard.press("Escape")
        self.check_center(7)
        page.locator("[data-clear-breakers]").click()
        self.open_share_preview()
        self.assertIn("0 / 28", preview.get_attribute("alt"))
        self.assertNotEqual(preview.evaluate("async img => pngHash(await (await fetch(img.src)).blob())"), preview_hash)

    def test_offline_share_card_rejects_stale_build(self):
        self.open_offline_with_paused_scans()
        page = self.page
        page.set_viewport_size({"width": 320, "height": 568})
        self.open_share_preview()
        expect(page.locator("#share-status")).to_contain_text("滚动")
        page.set_viewport_size({"width": 1440, "height": 1100})
        expect(page.locator("#share-status")).not_to_contain_text("滚动")
        page.set_viewport_size({"width": 375, "height": 720})
        page.evaluate("Object.defineProperty(navigator, 'clipboard', {value: undefined})")
        page.locator("#copy-share").click()
        expect(page.locator("#share-status")).to_contain_text("保存")
        expect(page.locator("#save-share")).to_be_visible()
        page.locator("#close-share").click()
        page.select_option("#span", "81")
        page.wait_for_function("window.scanRequests.length === 1")
        page.locator("#open-share").click()
        expect(page.locator("#share-preview")).to_be_hidden()
        expect(page.locator("#share-status")).to_be_visible()
        page.keyboard.press("Escape")
        page.evaluate("window.scanRequests[0].resume()")
        expect(page.locator("#body-summary")).to_contain_text("6′9″")
        self.open_share_preview()

    def test_share_card_breaker_gains_match_all_editor_rows(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri() + "?build=center-7")
        self.check_center(7)
        self.track_canvas_text()
        # All seven breakers are spent. The card still shows each attribute's
        # potential, excluding already applied gains from the remaining amount.
        page.locator("#breaker-budget").fill("7")
        page.locator("#breaker-budget").press("Enter")
        expect(page.locator("#breaker-left")).to_have_text("0")
        rows = page.evaluate("""() => {
            return Array.from(document.querySelectorAll(".base-row"), row => {
                const rail = row.nextElementSibling;
                const current = rail.querySelector("[data-result] b").textContent;
                const max = Number(rail.querySelector("[data-max]").textContent.match(/[0-9]+/)[0]);
                const gains = Array.from(rail.querySelectorAll("[data-step]"), b => b.textContent);
                return [row.querySelector("th span").textContent, current, row.querySelector("[data-number]").value,
                        ...gains.filter(g => g.startsWith("+")), max > current ? "余 +" + (max-current) : "已满"];
            });
        }""")
        self.open_share_preview()
        painted = page.evaluate("window.painted")
        self.assertEqual(len(rows), 21)
        for row in rows:
            start = painted.index(row[0])
            self.assertEqual(painted[start:start + len(row)], row)

    def test_cancel_build_load_keeps_editor(self):
        self.open_offline_with_paused_scans()
        page = self.page
        page.locator("#tab-editor").click()
        page.locator('[data-lock="0"]').click()
        page.locator("#open-library").click()
        page.locator("#preset-builds .load-build").first.click()
        expect(page.locator("#library-loading")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#build-library")).not_to_be_visible()
        self.assertTrue(page.evaluate("window.scanRequests[0].terminated"))
        expect(page.locator("#position")).to_have_value("SG")
        expect(page.locator('[data-lock="0"]')).to_have_attribute("aria-pressed", "true")

    def test_local_build_round_trip(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri() + "?build=center-3")
        self.check_center(3)
        name = "<b>测试存档</b>"
        page.locator('[data-lock="6"]').click()
        page.locator('[data-number="7"]').fill("56")
        page.locator("#breaker-budget").fill("9")
        page.locator('[data-step="1"][data-attr="0"]').click()
        page.locator("#open-library").click()
        page.locator("#build-name").fill(name)
        page.locator("#save-build button").click()
        expect(page.locator("#saved-builds strong")).to_have_text(name)
        page.reload()
        self.check_center(3)
        page.locator("#open-library").click()
        page.locator("#build-name").fill(name)
        page.once("dialog", lambda d: d.dismiss())
        page.locator("#save-build button").click()
        page.locator("#saved-builds .load-build").click()
        expect(page.locator('[data-lock="6"]')).to_have_attribute("aria-pressed", "true")
        expect(page.locator('[data-number="7"]')).to_have_value("56")
        expect(page.locator("#breaker-budget")).to_have_value("9")
        expect(page.locator("#breaker-used")).to_have_text("4")
        expect(page.locator('[data-step="1"][data-attr="0"]')).to_have_attribute("aria-pressed", "true")
        page.locator("#open-library").click()
        page.once("dialog", lambda d: d.accept())
        page.locator(".delete-build").click()
        page.reload()
        page.locator("#open-library").click()
        expect(page.locator("#library-empty")).to_be_visible()
        expect(page.locator("#preset-builds li")).to_have_count(9)

    def test_restore_merged_build_shows_original_edit_owner(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri() + "?build=center-3")
        self.check_center(3)
        page.select_option("#height", "83")
        expect(page.locator(".type-monogram")).to_have_text("T12")
        page.locator("#open-library").click()
        page.locator("#build-name").fill("同权重")
        page.locator("#save-build button").click()
        expect(page.locator("#saved-builds strong")).to_have_text("同权重")
        page.reload()
        self.check_center(3)
        page.locator("#open-library").click()
        page.locator("#saved-builds .load-build").click()
        expect(page.locator(".type-monogram")).to_have_text("T12")
        owner = page.locator("#edit-owner")
        expect(owner).to_be_visible()
        expect(owner).to_contain_text("T13")
        budget = page.locator("#breaker-budget")
        budget.fill("15")
        budget.press("Enter")
        expect(owner).to_be_visible()
        page.set_viewport_size({"width": 1120, "height": 650})
        self.check_editor_visible("[data-step]", 105)
        page.set_viewport_size({"width": 568, "height": 320})
        page.locator("#tab-editor").click()
        self.check_editor_visible("[data-jump]")
        page.set_viewport_size({"width": 1280, "height": 720})
        page.locator("#tab-editor").click()
        page.select_option("#height", "82")
        expect(page.locator(".type-monogram")).to_have_text("T13")
        expect(owner).to_be_hidden()
        expect(budget).to_have_value("15")

    def test_invalid_build_does_not_replace_current_allocation(self):
        page = self.page
        page.goto(self.url + "/?build=center-4")
        page.locator("#open-library").click()
        page.locator("#build-name").fill("测试")
        page.locator("#save-build button").click()
        page.locator("#preset-builds .load-build").first.click()
        expect(page.locator("#build-library")).not_to_be_visible()
        page.evaluate("""() => {
            const key = 'courtlab:build:v1:测试'
            const broken = JSON.parse(localStorage.getItem(key))
            broken.budget = 1
            localStorage.setItem(key, JSON.stringify(broken))
            localStorage.setItem('courtlab:build:v1:损坏', '{')
        }""")
        page.locator("#open-library").click()
        expect(page.locator("#saved-builds .load-build:disabled")).to_have_count(1)
        page.locator("#saved-builds .load-build:enabled").click()
        expect(page.locator("#library-status")).to_contain_text("未载入")
        page.locator("#close-library").click()
        self.check_center(3)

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

    def check_editor_visible(self, selector, count=21):
        elements = self.page.locator(selector)
        expect(elements).to_have_count(count)
        bounds = elements.evaluate_all("""elements => {
            const boxes = elements.map(el => el.getBoundingClientRect());
            return {
                top: Math.min(...boxes.map(b => b.top)),
                bottom: Math.max(...boxes.map(b => b.bottom)),
                header: document.querySelector(".body-section").getBoundingClientRect().bottom,
                width: document.documentElement.scrollWidth,
                hidden: boxes.some(b => !b.width || !b.height || b.left < 0 || b.right > innerWidth)
            };
        }""")
        self.assertFalse(bounds["hidden"])
        self.assertGreaterEqual(bounds["top"], bounds["header"] - 1)
        self.assertLessEqual(bounds["bottom"], self.page.viewport_size["height"])
        self.assertLessEqual(bounds["width"], self.page.viewport_size["width"])

    def check_editor_rotation(self, selector):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#tab-editor").click()
        self.check_editor_visible(selector)
        # Do not reselect the tab. That would scroll to the editor and mask a stale offset.
        for width, height in ((844, 390), (390, 844)):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
            self.check_editor_visible(selector)

    def test_overall_stays_in_tier_and_clear_of_points(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri())
        page.locator("#tab-editor").click()
        dunk = page.locator('[data-number="2"]')
        dunk.fill("45")
        dunk.press("Enter")
        expect(page.locator("#points")).to_have_text("305")
        overall = page.locator("#ovr")
        for width in (1120, 1366, 1920):
            page.set_viewport_size({"width": width, "height": 768})
            # Measure the text itself. The grid cells can fit even when the glyphs overlap.
            gap = page.evaluate("""() => {
                function textBox(selector) {
                    const range = document.createRange();
                    range.selectNodeContents(document.querySelector(selector));
                    return range.getBoundingClientRect();
                }
                return textBox("#points").left - textBox("#ovr").right;
            }""")
            self.assertGreater(gap, 0, width)
        self.assertAlmostEqual(float(overall.get_attribute("title")), 60.497957564362174)
        expect(overall).to_have_text("60.49")

    def test_all_attributes_fit_editor_viewport(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri())
        for width, height in ((1366, 768), (1280, 720), (1440, 900), (1280, 600), (1280, 650)):
            page.set_viewport_size({"width": width, "height": height})
            page.locator("#tab-editor").click()
            self.check_editor_visible(".base-row")
            self.check_editor_visible(".rail-row")
            self.check_editor_visible("[data-step]", 105)
        # Maxing out driving dunk links enough attributes to generate a multi-line notice.
        dunk = page.locator('[data-number="2"]')
        dunk.fill("95")
        dunk.press("Enter")
        message = page.locator("#edit-message")
        expect(message).to_contain_text("同步提高")
        self.assertEqual(message.get_attribute("title"), message.text_content())
        self.check_editor_visible("[data-step]", 105)
        page.locator("[data-reset]").click()
        page.locator('[data-base-step="1"]:enabled').first.click()
        page.locator('[data-step="1"]:enabled').first.click()
        self.check_editor_visible("[data-step]", 105)
        self.check_editor_rotation("[data-jump]")
        for width, height in ((1280, 576), (1280, 540), (915, 412), (667, 375),
                              (375, 667), (320, 568), (320, 520)):
            page.set_viewport_size({"width": width, "height": height})
            page.locator("#tab-editor").click()
            self.check_editor_visible("[data-jump]")
        page.locator('[data-jump="3"]').click()
        expect(page.locator('[data-lock="3"]')).to_be_focused()
        page.locator('[data-step="1"][data-attr="3"]').click()
        page.locator(".back-overview").click()
        self.check_editor_visible("[data-jump]")
        self.assertEqual(page.locator("[data-jump] b").all_text_contents(),
                         page.locator("[data-result] b").all_text_contents())

    def test_short_editor_deep_link_and_return_to_overview(self):
        page = self.page
        for width, height in ((1280, 540), (844, 390)):
            page.set_viewport_size({"width": width, "height": height})
            page.goto((server.ROOT / "index.html").as_uri() + "?build=center-3")
            expect(page.locator("#editor-view")).to_be_visible()
            self.check_editor_visible("[data-jump]")
            page.locator('[data-jump="20"]').click()
            expect(page.locator('[data-lock="20"]')).to_be_focused()
            self.check_editor_visible('[data-number="20"]', 1)
            page.locator(".back-overview").click()
            self.check_editor_visible("[data-jump]")

    def test_rotation_keeps_active_rating_draft_in_view(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        page.goto((server.ROOT / "index.html").as_uri())
        page.locator("#tab-editor").click()
        page.locator('[data-jump="1"]').click()
        layup = page.locator('[data-number="1"]')
        layup.fill("5")
        # Include switching between the full matrix and the compact overview.
        for width, height in ((844, 390), (1280, 720), (1280, 540)):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
            expect(layup).to_be_focused()
            expect(layup).to_have_value("5")
            self.check_editor_visible('[data-number="1"]', 1)
            if height < 600:
                sticky_bottom = page.locator(".breaker-matrix thead").evaluate("el => el.getBoundingClientRect().bottom")
                self.assertGreaterEqual(layup.bounding_box()["y"], sticky_bottom)
        page.keyboard.press("5")
        page.keyboard.press("Enter")
        expect(page.locator('[data-result="1"] span')).to_have_text("55")

    def test_attributes_without_a_valid_template_fit_editor_viewport(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri())
        page.select_option("#position", "PG")
        page.select_option("#height", "69")
        page.locator("#weight").fill("145")
        page.select_option("#span", "69")
        expect(page.locator("#body-summary")).to_contain_text("145 lb / 5′9″")
        page.locator("#tab-types").click()
        page.locator("#type-picker > summary").click()
        page.locator('[data-type="13"]').click()
        page.locator("#tab-editor").click()
        expect(page.locator("#detail [data-number]")).to_have_count(0)
        expect(page.locator('[data-readonly="0"]')).to_contain_text("4.96")
        expect(page.locator('[data-readonly="0"]')).to_contain_text("92")
        self.check_editor_rotation("[data-readonly]")
        for width, height in ((1366, 768), (1280, 540), (320, 520)):
            page.set_viewport_size({"width": width, "height": height})
            page.locator("#tab-editor").click()
            self.check_editor_visible("[data-readonly]")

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

    def test_rank_types_by_attribute_weight(self):
        page = self.page
        page.goto((server.ROOT / "index.html").as_uri())
        page.locator("#tab-types").click()
        page.get_by_role("radio", name="类型排名").check()
        attribute = page.locator("#rank-attribute")
        order = page.get_by_label("类型权重排序")
        rows = page.locator("#weight-ranking button")

        def ranking():
            return rows.evaluate_all("""items => items.map(item => [
                Number(item.dataset.rankedType),
                Number(item.querySelector(".rank-weight").textContent)
            ])""")

        descending = ranking()
        expect(attribute.locator("option:checked")).to_have_text("抢断")
        self.assertEqual(descending[0], [12, 10.40])
        self.assertEqual(descending[-2:], [[6, 2.70], [1, 2.51]])
        order.select_option("asc")
        ascending = ranking()
        order.select_option("original")
        original = ranking()
        self.assertEqual([item[0] for item in original], list(range(15)))
        self.assertEqual(descending, sorted(original, key=lambda item: -item[1]))
        self.assertEqual(ascending, sorted(original, key=lambda item: item[1]))
        order.select_option("desc")
        attribute.select_option(label="罚球")
        self.assertEqual(ranking(), [[i, 0.75] for i in range(15)])
        attribute.select_option(label="三分")
        self.assertEqual(ranking()[0], [6, 10.82])
        rows.nth(1).click()
        expect(page.locator("#type-choice")).to_contain_text("T9")
        expect(rows.nth(1)).to_have_attribute("aria-pressed", "true")
        page.locator("#tab-editor").click()
        expect(page.locator(".type-monogram")).to_have_text("T9")
        page.locator("#tab-types").click()
        expect(attribute.locator("option:checked")).to_have_text("三分")
        page.get_by_text("同起点", exact=True).click()
        expect(order).to_be_hidden()
        expect(page.locator("#weight-ranking .rank-gain")).to_have_count(21)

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
            window.originalWorker = window.Worker;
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

    def start_editor_weight_scan(self, mode=None):
        self.open_offline_with_paused_scans()
        page = self.page
        page.locator("#tab-editor").click()
        if mode:
            page.locator(f'[data-mode="{mode}"]').click()
        weight = page.locator("#weight")
        weight.fill("216")
        weight.press("Tab")
        page.wait_for_function("window.scanRequests.length === 1")

    def finish_weight_scan(self):
        self.page.evaluate("window.scanRequests[0].resume()")
        expect(self.page.locator("#body-summary")).to_contain_text("216 lb")

    def test_draft_updates_linked_limits_before_first_click_across_rescan(self):
        page = self.page
        for during_scan in (False, True):
            with self.subTest(during_scan=during_scan):
                self.start_editor_weight_scan("max")
                if not during_scan:
                    self.finish_weight_scan()
                draft = page.locator('[data-number="0"]')
                draft.fill("25")
                if during_scan:
                    self.finish_weight_scan()
                expect(draft).to_be_focused()
                expect(draft).to_have_value("25")
                defense = page.locator('[data-number="12"]')
                expect(defense).to_have_value("78")
                expect(defense).to_have_attribute("max", "99")
                expect(page.locator('[data-slider="12"]')).to_have_attribute("aria-valuemax", "99")
                plus = page.locator('[data-base-step="1"][data-index="12"]')
                expect(plus).to_be_enabled()
                plus.click()
                expect(defense).to_have_value("79")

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
