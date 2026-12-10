import os
import tempfile
import unittest
from unittest.mock import patch

import app as game
import player_save


class BattleEntryTransitionTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.save_path = os.path.join(self.tempdir.name, "profile.json")
        self.save_patch = patch.dict(os.environ, {"DAJIBAI_SAVE": self.save_path})
        self.save_patch.start()
        player_save.bind_scope("")
        self.client = game.app.test_client()

    def tearDown(self):
        player_save.bind_scope("")
        self.save_patch.stop()
        self.tempdir.cleanup()

    def test_old_saves_migrate_with_transition_locked_and_disabled(self):
        profile = player_save._normalized({"version": 3, "coins": 420})

        self.assertEqual(profile["version"], player_save.SAVE_VERSION)
        self.assertEqual(profile["coins"], 420)
        self.assertFalse(profile["battle_entry_transition_unlocked"])
        self.assertFalse(profile["battle_entry_transition_enabled"])
        self.assertFalse(profile["battle_entry_road_unlocked"])
        self.assertEqual(profile["battle_entry_selected_effect"], "classic")

    def test_v4_circle_setting_migrates_and_malformed_effect_defaults_safely(self):
        migrated = player_save._normalized({
            "version": 4,
            "battle_entry_transition_unlocked": True,
            "battle_entry_transition_enabled": True,
        })
        self.assertEqual(migrated["battle_entry_selected_effect"], "circle")
        self.assertTrue(migrated["battle_entry_transition_enabled"])

        malformed = player_save._normalized({"battle_entry_selected_effect": []})
        self.assertEqual(malformed["battle_entry_selected_effect"], "classic")

    def test_transition_purchase_uses_fixed_price_and_setting_is_persistent(self):
        profile = player_save.load()
        profile["coins"] = 2000
        player_save.write(profile)

        locked = self.client.post("/api/settings/battle-entry-transition", json={"enabled": True})
        self.assertEqual(locked.status_code, 403)

        purchased = self.client.post("/api/shop/buy-transition")
        self.assertEqual(purchased.status_code, 200)
        self.assertEqual(purchased.get_json()["coins"], 500)
        self.assertTrue(purchased.get_json()["battle_entry_transition_unlocked"])
        self.assertFalse(purchased.get_json()["battle_entry_transition_enabled"])

        shop = self.client.get("/shop")
        self.assertIn(b'data-transition-shop-card data-price="1500"', shop.data)
        self.assertIn("圆环入场动画".encode(), shop.data)
        self.assertIn(b'data-shop-page="heroes"', shop.data)
        self.assertIn(b'data-shop-page="effects"', shop.data)
        self.assertIn(b'data-shop-tab="heroes"', shop.data)
        self.assertIn(b'data-shop-tab="effects"', shop.data)
        self.assertIn(b'data-road-transition-shop-card data-price="1500"', shop.data)
        disabled_battle = self.client.get("/battle?hero=volt")
        self.assertNotIn(b'class="map-transition entry-cinematic"', disabled_battle.data)

        enabled = self.client.post("/api/settings/battle-entry-transition", json={"enabled": True})
        self.assertEqual(enabled.status_code, 200)
        self.assertTrue(enabled.get_json()["battle_entry_transition_enabled"])
        self.assertTrue(player_save.load()["battle_entry_transition_enabled"])

        battle = self.client.get("/battle?hero=volt")
        self.assertEqual(battle.status_code, 200)
        self.assertIn(b'class="map-transition entry-cinematic"', battle.data)
        self.assertIn(b'class="battle-entry-cinematic battle-entry-circle-scene"', battle.data)

        repeated_purchase = self.client.post("/api/shop/buy-transition")
        self.assertEqual(repeated_purchase.status_code, 200)
        self.assertTrue(repeated_purchase.get_json()["already"])
        self.assertEqual(repeated_purchase.get_json()["coins"], 500)

    def test_road_effect_purchase_selection_and_battle_rendering(self):
        profile = player_save.load()
        profile["coins"] = 1500
        player_save.write(profile)

        locked = self.client.post("/api/settings/battle-entry-transition", json={"effect": "road"})
        self.assertEqual(locked.status_code, 403)

        purchased = self.client.post("/api/shop/buy-road-transition")
        self.assertEqual(purchased.status_code, 200)
        self.assertEqual(purchased.get_json()["coins"], 0)
        self.assertTrue(purchased.get_json()["battle_entry_road_unlocked"])

        selected = self.client.post("/api/settings/battle-entry-transition", json={"effect": "road"})
        self.assertEqual(selected.status_code, 200)
        self.assertEqual(selected.get_json()["battle_entry_selected_effect"], "road")
        self.assertFalse(selected.get_json()["battle_entry_transition_enabled"])

        battle = self.client.get("/battle?hero=volt")
        self.assertEqual(battle.status_code, 200)
        self.assertIn(b'class="map-transition entry-cinematic"', battle.data)
        self.assertIn(b'class="battle-entry-cinematic battle-entry-road-scene"', battle.data)
        self.assertIn("正在进入战场".encode(), battle.data)
        self.assertIn(b'class="battle-entry-road-track"', battle.data)

        repeated_purchase = self.client.post("/api/shop/buy-road-transition")
        self.assertEqual(repeated_purchase.status_code, 200)
        self.assertTrue(repeated_purchase.get_json()["already"])
        self.assertEqual(repeated_purchase.get_json()["coins"], 0)

    def test_purchase_rejects_insufficient_coins_and_toggle_rejects_non_boolean(self):
        poor = self.client.post("/api/shop/buy-transition")
        self.assertEqual(poor.status_code, 400)
        self.assertEqual(poor.get_json()["reason"], "poor")

        invalid = self.client.post("/api/settings/battle-entry-transition", json={"enabled": "true"})
        self.assertEqual(invalid.status_code, 400)


if __name__ == "__main__":
    unittest.main()
