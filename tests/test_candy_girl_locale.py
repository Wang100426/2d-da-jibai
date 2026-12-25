"""三语一致性冒烟检查：新增英雄「糖果女孩」与三语文案包的结构对齐。"""
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOCALES = ("zh", "en", "ja")
CANDY_CARDS = (
    "candy-super-sugar",
    "candy-candy-candy",
    "candy-bomb-surprise",
    "candy-super-lollipop",
    "candy-marshmallow",
)
CANDY_SKILLS = ("candy-ult", "candy-bomb", "candy-lollipop")
BATTLE_SECTIONS = ("messages", "phrases", "effects", "basic_hit", "templates", "obstacles")
# 简体独有字形（日语里不存在），用来抓"直接复制中文文案"的串行错误
SIMPLIFIED_ONLY = set("记动减杀敌弹战击缚绕颗伤银铁灵币锁弃刘则")


def load(language):
    return json.loads((ROOT / "locale" / f"{language}.json").read_text(encoding="utf-8"))


PACKAGES = {lang: load(lang) for lang in LOCALES}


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
