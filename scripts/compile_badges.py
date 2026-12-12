"""Compile creation badge tiers and token breakpoints from the pinned rules dataset."""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("dataset", type=Path)
args = parser.parse_args()

def records(filename):
    return json.loads((args.dataset / "badges" / filename).read_text())["data"]

names = {
    "float_game": "抛投高手", "posterizer": "隔扣达人", "rise_up": "强硬篮下",
    "aerial_wizard": "空中作业", "hook_specialist": "勾手专家", "post_fade_phenom": "背身投篮大师",
    "deadeye": "神射手", "limitless_range": "射程无限", "slippery_offball": "无球跑位",
    "bail_out": "应变大师", "break_starter": "一传大师", "dimer": "十美分",
    "handles_for_days": "运球老手", "unpluckable": "护球大师", "post_lockdown": "背身封防者",
    "challenger": "防守干扰", "off_ball_pest": "无球跑位杀手", "pick_dodger": "挡拆躲闪者",
    "glove": "持球抢断大师", "interceptor": "拦截者", "pogostick": "弹跳大师",
    "brick_wall": "铜墙铁壁", "immovable_enforcer": "稳健防守者", "layup_mixmaster": "花式上篮手",
    "paint_prodigy": "内线上篮高手", "physical_finisher": "对抗上篮手", "post_powerhouse": "背身对抗高手",
    "mini_marksman": "迷你射手", "versatile_visionary": "球场视野", "ankle_assassin": "脚踝杀手",
    "lightning_launch": "闪电启动", "strong_handle": "强力控球", "high_flying_denier": "高飞干扰者",
    "paint_patroller": "禁区巡逻员", "ghost_stepper": "假动作大师", "post_spin_catalyst": "背篮转身大师",
    "set_and_fire": "定点开火", "arc_cadence": "弧线节奏", "static_middy": "静态中投",
    "smooth_operator": "丝滑圣手", "quick_trigger": "快枪手", "pace": "起速专家",
    "wall_up": "举手干扰", "seatbelt": "死亡缠绕", "ankle_braces": "不倒翁",
    "crasher": "抢板艺术", "possession_closer": "回合终结者", "sync_snatcher": "同步截球者",
    "boxout_boss": "卡位魔王", "breaker": "篮下突围者", "flash": "转换大师",
    "work_horse": "争球狂人", "bruiser": "好斗者",
}
display_names = {"pogostick":"Pogo Stick", "slippery_offball":"Slippery Off-Ball",
                 "off_ball_pest":"Off-Ball Pest", "high_flying_denier":"High-Flying Denier"}
groups = {"finishing":"终结","shooting":"投射","playmaking":"组织","defense":"防守","rebounding":"篮板","physicals":"身体"}
requirements = {(r["badge"],r["tier"]):r["requirements"] for r in records("tier_requirements.json")}
badges = []
for r in records("definitions.json"):
    if not r["allowed"]:
        continue
    key = r["name"]
    tiers = []
    for tier in ["bronze","silver","gold","hall_of_fame"]:
        tiers.append([{"index":q["attribute"],"min":q["minimum"],"next":q["operator_to_next"]}
                      for q in requirements[r["badge"],tier]])
    badges.append(dict(id=r["badge"],name=names[key],english=display_names.get(key,key.replace("_"," ").title()),
                       group=groups[r["discipline"]],height=r["height_inches"],tiers=tiers))
out = Path(__file__).resolve().parents[1] / "badges-data.js"
tokens = {}
for r in sorted(records("token_contributions.json"),
                key=lambda row: (row["height_inches"], row["attribute"], row["rating"])):
    table = tokens.setdefault(r["height_inches"], [[] for _ in range(21)])
    breaks = table[r["attribute"]]
    increase = sum(r["tokens"]) - len(breaks)
    if increase < 0:
        raise ValueError("Non-monotonic token contribution")
    breaks.extend([r["rating"]] * increase)
# Above 6′9″ the source reports zero for every single attribute at every
# rating, contradicting measured builds. Exclude those entire height tables.
tokens = {h: table for h, table in tokens.items() if any(table)}
out.write_text("// NBA 2K HQ creation badge requirements. See SOURCES.md.\nglobalThis.BuildBadges = "
               + json.dumps(badges,ensure_ascii=False,separators=(",",":"))+";\n"
               + "globalThis.BuildTokenThresholds = "
               + json.dumps(tokens,separators=(",",":"))+";\n")
