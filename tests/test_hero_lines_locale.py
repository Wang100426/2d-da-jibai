"""英雄说话气泡台词库与三语文案包（含糖果女孩）的同构与文案质量检查。"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOCALES = ("zh", "en", "ja")
KINDS = ("idle", "attack", "skill", "kill", "death")
PACKAGES = {
    lang: json.loads((ROOT / "locale" / f"{lang}.json").read_text(encoding="utf-8"))
    for lang in LOCALES
}
HERO_IDS = set(PACKAGES["zh"]["heroes"])
# 简体独有字形（排除「点」等日中同形字，避免「得点」误报）
SIMPLIFIED_ONLY = set("记动减杀敌弹战击缚绕颗伤银铁灵币锁弃刘则车冲报练胜护响鸣竖跃骚馆该说进连层获给")

CANDY_CARDS = (
    "candy-super-sugar",
    "candy-candy-candy",
    "candy-bomb-surprise",
    "candy-super-lollipop",
    "candy-marshmallow",
)
CANDY_SKILLS = ("candy-ult", "candy-bomb", "candy-lollipop")
BATTLE_SECTIONS = ("messages", "phrases", "effects", "basic_hit", "templates", "obstacles")


def flat_keys(node, prefix=""):
    keys = set()
    if isinstance(node, dict):
        for key, value in node.items():
            keys |= flat_keys(value, f"{prefix}.{key}" if prefix else key)
    elif isinstance(node, list):
        for index, value in enumerate(node):
            keys |= flat_keys(value, f"{prefix}[{index}]")
    else:
        keys.add(prefix)
    return keys


def string_leaves(node, prefix=""):
    """产出 (路径, 字符串) 对，用来检查串语。"""
    if isinstance(node, dict):
        for key, value in node.items():
            yield from string_leaves(value, f"{prefix}.{key}" if prefix else key)
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from string_leaves(value, f"{prefix}[{index}]")
    elif isinstance(node, str):
        yield prefix, node


def section_keys(language, path):
    node = PACKAGES[language]
    for part in path.split("."):
        node = node[part]
    return flat_keys(node)




class HeroLinesLocaleTests(unittest.TestCase):
    def test_hero_set_matches_roster(self):
        for lang in LOCALES:
            with self.subTest(lang=lang):
                self.assertEqual(set(PACKAGES[lang]["hero_lines"]), HERO_IDS)

    def test_kinds_and_counts_are_parallel(self):
        for lang in LOCALES:
            for hero in HERO_IDS:
                lines = PACKAGES[lang]["hero_lines"][hero]
                self.assertEqual(set(lines), set(KINDS), f"{lang}.{hero}")
                for kind in KINDS:
                    self.assertGreaterEqual(len(lines[kind]), 2, f"{lang}.{hero}.{kind}")
                    self.assertEqual(len(lines[kind]), len(PACKAGES["zh"]["hero_lines"][hero][kind]),
                                     f"{lang}.{hero}.{kind} count mismatch")

    def test_lines_are_clean_and_short_enough_for_bubble(self):
        for lang in LOCALES:
            for hero, kinds in PACKAGES[lang]["hero_lines"].items():
                for kind, lines in kinds.items():
                    for line in lines:
                        with self.subTest(lang=lang, hero=hero, kind=kind, line=line):
                            self.assertIsInstance(line, str)
                            self.assertTrue(line.strip())
                            self.assertNotIn("\n", line)
                            self.assertIsNone(re.search(r"\{[a-zA-Z_]+\}", line))
                            self.assertLessEqual(len(line), 70)

    def test_no_duplicate_line_within_hero(self):
        for lang in LOCALES:
            for hero, kinds in PACKAGES[lang]["hero_lines"].items():
                all_lines = [line for lines in kinds.values() for line in lines]
                self.assertEqual(len(all_lines), len(set(all_lines)), f"{lang}.{hero}")

    def test_japanese_lines_have_no_simplified_chinese(self):
        for hero, kinds in PACKAGES["ja"]["hero_lines"].items():
            for kind, lines in kinds.items():
                for line in lines:
                    leaked = SIMPLIFIED_ONLY.intersection(line)
                    self.assertFalse(leaked, f"ja.{hero}.{kind}: {line} -> {leaked}")

    def test_signature_heroes_keep_their_voice(self):
        zh = PACKAGES["zh"]["hero_lines"]
        self.assertTrue(any("糖" in line for kind in KINDS for line in zh["candy_girl"][kind]))
        self.assertTrue(any("摇滚" in line or "乐队" in line for kind in KINDS for line in zh["band_girl"][kind]))
        self.assertTrue(any("三十年" in line for kind in KINDS for line in zh["dualblade"][kind]))
        self.assertTrue(any("服务器" in line for kind in KINDS for line in zh["it_teacher"][kind]))


class CandyGirlLocaleTests(unittest.TestCase):
    def test_heroes_and_upgrades_share_same_structure(self):
        for section in ("heroes", "upgrades"):
            base = section_keys("zh", section)
            for language in ("en", "ja"):
                other = section_keys(language, section)
                self.assertEqual(base - other, set(), f"{section}.{language} 缺键")
                self.assertEqual(other - base, set(), f"{section}.{language} 多键")

    def test_battle_sections_share_same_structure(self):
        # patterns 是 zh→目标语的替换表，长度天然不同，只比对结构
        for section in BATTLE_SECTIONS:
            base = section_keys("zh", f"battle.{section}")
            for language in ("en", "ja"):
                other = section_keys(language, f"battle.{section}")
                self.assertEqual(base - other, set(), f"battle.{section}.{language} 缺键")
                self.assertEqual(other - base, set(), f"battle.{section}.{language} 多键")
        for language in LOCALES:
            self.assertIsInstance(PACKAGES[language]["battle"].get("patterns"), list)

    def test_candy_girl_entry_complete_in_every_language(self):
        for language in LOCALES:
            hero = PACKAGES[language]["heroes"].get("candy_girl")
            self.assertIsNotNone(hero, f"{language} 缺 heroes.candy_girl")
            for field in ("name", "class_name", "tagline", "initial"):
                self.assertTrue(hero.get(field), f"{language} heroes.candy_girl.{field} 为空")
            self.assertEqual(set(hero.get("skills", {})), set(CANDY_SKILLS), language)
            for skill_id, skill in hero.get("skills", {}).items():
                for field in ("name", "description", "detail_description", "kind"):
                    self.assertTrue(skill.get(field), f"{language} {skill_id} 缺 {field}")
            self.assertTrue(hero["passive"].get("name"), language)
            self.assertTrue(hero["passive"].get("description"), language)

    def test_five_cards_present_in_every_language(self):
        for language in LOCALES:
            for card in CANDY_CARDS:
                entry = PACKAGES[language]["upgrades"].get(card)
                self.assertIsNotNone(entry, f"{language} 缺 upgrades.{card}")
                self.assertTrue(entry.get("name"), f"{language} {card} 名称为空")
                self.assertTrue(entry.get("description"), f"{language} {card} 描述为空")

    def test_battle_text_has_candy_entries(self):
        for language in LOCALES:
            battle = PACKAGES[language]["battle"]
            self.assertIn("糖果", battle.get("effects", {}), language)
            self.assertIn("糖果", battle.get("messages", {}), language)
            templates = battle.get("templates", {})
            candy_templates = [key for key in templates if key.startswith(("float.candy", "skill.candy"))]
            self.assertGreaterEqual(len(candy_templates), 14, f"{language} 糖果战斗文案过少")

    def test_no_language_mixing(self):
        for key, value in string_leaves(PACKAGES["ja"]["heroes"]["candy_girl"]):
            self.assertFalse(any(ch in value for ch in SIMPLIFIED_ONLY), f"ja 串入简体字：{key}")
        for key, value in string_leaves(PACKAGES["en"]["heroes"]["candy_girl"]):
            self.assertFalse(any("\u4e00" <= ch <= "\u9fff" for ch in value), f"en 串入中文：{key}")

    def test_hero_roster_matches_locale_packages(self):
        try:
            import app as game
        except ImportError as exc:  # 没装 Flask 的环境跳过，不影响文案检查
            self.skipTest(f"flask 不可用：{exc}")
        hero_ids = {hero["id"] for hero in game.HEROES}
        self.assertIn("candy_girl", hero_ids)
        for language in LOCALES:
            locale_ids = set(PACKAGES[language].get("heroes", {}))
            self.assertEqual(hero_ids - locale_ids, set(), f"{language} 缺英雄条目")
            self.assertEqual(locale_ids - hero_ids, set(), f"{language} 多余英雄条目")


if __name__ == "__main__":
    unittest.main()
