"""英雄说话气泡台词库的三语同构与文案质量检查。"""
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


if __name__ == "__main__":
    unittest.main()
