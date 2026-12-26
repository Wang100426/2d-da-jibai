"""三语一致性冒烟检查：新增英雄「乐队少女」与三语文案包的结构对齐。"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOCALES = ("zh", "en", "ja")
BAND_SKILLS = ("band-ult", "band-chord", "band-show")
BATTLE_SECTIONS = ("messages", "phrases", "effects", "basic_hit", "templates", "obstacles")
# 简体独有字形（日语里不存在），用来抓「直接复制中文文案」的串行错误
SIMPLIFIED_ONLY = set("记动减杀敌弹战击缚绕颗伤银铁灵币锁弃刘则车冲报练胜护响鸣竖跃骚馆点该说进连层获给")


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


class BandGirlLocaleTests(unittest.TestCase):
    def test_heroes_and_upgrades_share_same_structure(self):
        for section in ("heroes", "upgrades"):
            base = section_keys("zh", section)
            for language in ("en", "ja"):
                other = section_keys(language, section)
                self.assertEqual(base - other, set(), f"{section}.{language} 缺键")
                self.assertEqual(other - base, set(), f"{section}.{language} 多键")

    def test_battle_sections_share_same_structure(self):
        for section in BATTLE_SECTIONS:
            base = section_keys("zh", f"battle.{section}")
            for language in ("en", "ja"):
                other = section_keys(language, f"battle.{section}")
                self.assertEqual(base - other, set(), f"battle.{section}.{language} 缺键")
                self.assertEqual(other - base, set(), f"battle.{section}.{language} 多键")

    def test_band_girl_entry_complete_in_every_language(self):
        for language in LOCALES:
            hero = PACKAGES[language]["heroes"].get("band_girl")
            self.assertIsNotNone(hero, f"{language} 缺 heroes.band_girl")
            for field in ("name", "class_name", "tagline", "initial"):
                self.assertTrue(hero.get(field), f"{language} heroes.band_girl.{field} 为空")
            self.assertEqual(set(hero.get("skills", {})), set(BAND_SKILLS), language)
            for skill_id, skill in hero.get("skills", {}).items():
                for field in ("name", "description", "detail_description", "kind"):
                    self.assertTrue(skill.get(field), f"{language} {skill_id} 缺 {field}")
            self.assertTrue(hero["passive"].get("name"), language)
            self.assertTrue(hero["passive"].get("description"), language)

    def test_band_templates_present_with_consistent_placeholders(self):
        keys = [key for key in PACKAGES["zh"]["battle"]["templates"]
                if ".band_" in key or key.startswith("basic.band")]
        self.assertGreaterEqual(len(keys), 10)
        for key in keys:
            placeholders = []
            for language in LOCALES:
                self.assertTrue(PACKAGES[language]["battle"]["templates"].get(key), (language, key))
                placeholders.append(set(re.findall(r"{[^}]+}", PACKAGES[language]["battle"]["templates"][key])))
            self.assertEqual(placeholders[0], placeholders[1], key)
            self.assertEqual(placeholders[0], placeholders[2], key)

    def test_no_language_mixing(self):
        for key, value in string_leaves(PACKAGES["ja"]["heroes"]["band_girl"]):
            self.assertFalse(any(ch in value for ch in SIMPLIFIED_ONLY), f"ja 串入简体字：{key}")
        for key, value in string_leaves(PACKAGES["en"]["heroes"]["band_girl"]):
            self.assertFalse(any("\u4e00" <= ch <= "\u9fff" for ch in value), f"en 串入中文：{key}")

    def test_hero_roster_matches_locale_packages(self):
        try:
            import app as game
        except ImportError as exc:
            self.skipTest(f"flask 不可用：{exc}")
        hero_ids = {hero["id"] for hero in game.HEROES}
        self.assertIn("band_girl", hero_ids)
        for language in LOCALES:
            locale_ids = set(PACKAGES[language].get("heroes", {}))
            self.assertEqual(hero_ids - locale_ids, set(), f"{language} 缺英雄条目")
            self.assertEqual(locale_ids - hero_ids, set(), f"{language} 多余英雄条目")


if __name__ == "__main__":
    unittest.main()
