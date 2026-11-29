import json
import pathlib
import unittest

import app as game

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOCALES = ("zh", "en", "ja")

EXPECTED_TYPES = {
    "volt": "SP",
    "moss": "PL",
    "luna": "LD",
    "tech": "TC",
    "pipa": "MS",
    "volt2": "MS",
    "sakura": "PL",
    "jianghu": "CW",
    "skater": "SP",
    "bball": "SP",
    "dual_tone": "MS",
    "star_messenger": "LD",
    "grapple": "CW",
    "blood_reaper": "LD",
    "void_bastion": "TC",
    "light_dark": "LD",
}


class WeaponTypeDataTests(unittest.TestCase):
    def test_every_hero_has_its_assigned_weapon_type(self):
        actual = {hero["id"]: hero.get("weapon_type") for hero in game.HEROES}
        self.assertEqual(actual, EXPECTED_TYPES)
        self.assertEqual(set(actual.values()), set(game.WEAPON_TYPES))

    def test_generation_and_counter_cycles_are_exclusive(self):
        seen_generates = set()
        seen_beats = set()
        for code in game.WEAPON_TYPES:
            generated = game.WEAPON_GENERATES[code]
            beaten = game.WEAPON_STRONG_AGAINST[code]
            self.assertNotEqual(generated, beaten)
            seen_generates.add(generated)
            seen_beats.add(beaten)
        self.assertEqual(seen_generates, set(game.WEAPON_TYPES))
        self.assertEqual(seen_beats, set(game.WEAPON_TYPES))
        self.assertEqual(
            {code: game.WEAPON_RELATIONS[code]["beats"] for code in game.WEAPON_TYPES},
            game.WEAPON_STRONG_AGAINST,
        )

    def test_localized_heroes_and_roster_carry_weapon_type(self):
        for language in LOCALES:
            heroes = game.localized_heroes(language)
            self.assertEqual(len(heroes), len(EXPECTED_TYPES))
            for hero in heroes:
                self.assertEqual(hero["weapon_type"], EXPECTED_TYPES[hero["id"]])
            roster = {entry["id"]: entry["weaponType"] for entry in game.hero_roster(language)}
            self.assertEqual(roster, EXPECTED_TYPES)

    def test_three_locale_packages_keep_same_weapon_schema(self):
        packages = {}
        for language in LOCALES:
            package = json.loads((ROOT / "locale" / f"{language}.json").read_text(encoding="utf-8"))
            packages[language] = package["weapon_types"]
            self.assertEqual(set(package["weapon_types"]), set(game.WEAPON_TYPES))
            for code in game.WEAPON_TYPES:
                entry = package["weapon_types"][code]
                self.assertEqual(set(entry), {"name", "description", "color"})
                self.assertTrue(entry["name"])
                self.assertTrue(entry["description"])
        self.assertEqual(set(packages["zh"]), set(packages["en"]))
        self.assertEqual(set(packages["en"]), set(packages["ja"]))
        self.assertNotEqual(packages["zh"]["MS"]["name"], packages["en"]["MS"]["name"])
        self.assertNotIn("这属为们么", "".join(
            item[key] for item in packages["ja"].values()
            for key in ("name", "description")
        ))

    def test_pages_render_weapon_badges_and_battle_config(self):
        client = game.app.test_client()
        battle = client.get("/battle?hero=volt").get_data(as_text=True)
        self.assertEqual(client.get("/battle?hero=volt").status_code, 200)
        self.assertIn('weaponType: "SP"', battle)
        self.assertIn('"generates"', battle)
        self.assertIn('"beats"', battle)
        for language in LOCALES:
            select = client.get(f"/select?lang={language}").get_data(as_text=True)
            shop = client.get(f"/shop?lang={language}").get_data(as_text=True)
            self.assertIn("weapon-badge", select)
            self.assertIn("WEAPON_TYPES", select)
            self.assertGreaterEqual(shop.count('class="weapon-badge shop-weapon"'),
                                    len(EXPECTED_TYPES))


if __name__ == "__main__":
    unittest.main()
