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
    "dualblade": "CW",
    "it_teacher": "TC",
    "candy_girl": "PL",
    "band_girl": "MS",
}


class WeaponTypeDataTests(unittest.TestCase):
    def test_every_hero_has_its_assigned_weapon_type(self):
        actual = {hero["id"]: hero.get("weapon_type") for hero in game.HEROES}
        self.assertEqual(actual, EXPECTED_TYPES)
        self.assertEqual(set(actual.values()), set(game.WEAPON_TYPES))

    def test_relation_table_is_fully_symmetric(self):
        relations = game.WEAPON_RELATIONS
        for code in game.WEAPON_TYPES:
            beats = relations[code]["beats"]
            weak = relations[code]["resisted_by"]
            generates = relations[code]["generates"]
            self.assertEqual(len(beats), 2, code)
            self.assertEqual(len(weak), 2, code)
            self.assertEqual(len(generates), 1, code)
            self.assertNotIn(code, beats + weak + generates)
            self.assertEqual(set(generates), set(game.WEAPON_GENERATES[code]))
            self.assertEqual(set(beats), set(game.WEAPON_STRONG_AGAINST[code]))
            # 反向关系必须对称：A 克 B ⇔ B 被 A 克
            for other in game.WEAPON_TYPES:
                self.assertEqual(other in beats, code in relations[other]["resisted_by"])
                self.assertEqual(other in generates, code in relations[other]["generates"])
        # 15 对关系恰好每对一种，没有互克、没有相生又克制
        import itertools
        for left, right in itertools.combinations(game.WEAPON_TYPES, 2):
            kinds = []
            if right in relations[left]["beats"]:
                kinds.append("beat")
            if left in relations[right]["beats"]:
                kinds.append("reversed-beat")
            if right in relations[left]["generates"] or left in relations[right]["generates"]:
                kinds.append("generate")
            self.assertEqual(len(kinds), 1, (left, right, kinds))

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
            for key in ("WEAPON_GUIDE_TITLE", "WEAPON_GUIDE_HINT",
                        "WEAPON_GUIDE_BEATS", "WEAPON_GUIDE_RESISTED",
                        "WEAPON_GUIDE_GENERATES"):
                self.assertTrue(package["ui"].get(key), (language, key))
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
            self.assertIn('class="weapon-guide"', select)
            self.assertGreaterEqual(select.count('data-weapon-guide="'), len(game.WEAPON_TYPES))
            self.assertIn("WEAPON_RELATIONS", select)
            for code in game.WEAPON_TYPES:
                self.assertIn(f'data-weapon-guide="{code}"', select)

    def test_home_uses_glass_profile_without_house_title(self):
        response = game.app.test_client().get("/")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertNotIn("霓虹公寓", html)
        self.assertIn('class="home-identity"', html)
        self.assertIn("靠近物件后按 E 交互", html)
        home_css = (ROOT / "static" / "home.css").read_text(encoding="utf-8")
        self.assertIn(".home-world{position:fixed;z-index:1;inset:0;", home_css)
        self.assertIn(".house-floor{position:absolute;inset:0;", home_css)


if __name__ == "__main__":
    unittest.main()
