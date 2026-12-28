/**
 * The art bucket's file for each picture, by the name the game calls it; both have their extension.
 * A name that isn't here has no file yet, and is asked for as it is. The names are the paths the
 * files had in `v3/`, before the bucket was sorted.
 */
export const artFiles: Readonly<Record<string, string | undefined>> = {
	"animals/chicken/chicken-eat.webp": "map/animals/chicken/chicken-eat.webp",
	"animals/chicken/chicken-idle-side.webp": "map/animals/chicken/chicken-idle-side.webp",
	"animals/chicken/chicken-walk-side.webp": "map/animals/chicken/chicken-walk-side.webp",
	"animals/cow/cow-eat.webp": "map/animals/cow/cow-eat.webp",
	"animals/cow/cow-idle-side.webp": "map/animals/cow/cow-idle-side.webp",
	"animals/cow/cow-walk-side.webp": "map/animals/cow/cow-walk-side.webp",
	"bakery.webp": "map/buildings/bakery.webp",
	"barn-building.webp": "map/buildings/barn.webp",
	"barn.webp": "map/buildings/barn.webp",
	"bread.webp": "icons/goods/bread.webp",
	"butter.webp": "icons/goods/butter.webp",
	"chicken-feed.webp": "icons/feed/chicken-feed.webp",
	"coins.webp": "icons/coins.webp",
	"cookies.webp": "icons/goods/cookies.webp",
	"corn-1.webp": "map/crops/corn/1.webp",
	"corn-2.webp": "map/crops/corn/2.webp",
	"corn-3.webp": "map/crops/corn/3.webp",
	"corn.webp": "icons/harvest/corn.webp",
	"cow-feed.webp": "icons/feed/cow-feed.webp",
	"cream.webp": "icons/goods/cream.webp",
	"feed-mill.webp": "map/buildings/feed-mill.webp",
	"grass-tile.webp": "map/grass-tile.webp",
	"icons/bell.webp": "icons/bell.webp",
	"icons/cheese.webp": "icons/goods/cheese.webp",
	"icons/egg-basket.webp": "icons/goods/egg-basket.webp",
	"icons/egg.webp": "icons/goods/egg.webp",
	"icons/favicon-180.png": "favicon-180.png",
	"icons/favicon-64.png": "favicon-64.png",
	"icons/milk-pail.webp": "icons/goods/milk_pail.webp",
	"icons/milk.webp": "icons/goods/milk.webp",
	"level-crate-open.webp": "icons/level-crate-open.webp",
	"level-crate.webp": "icons/level-crate.webp",
	"order-board.webp": "icons/order-board.webp",
	"order-list.webp": "icons/order-list.webp",
	"order-stall.webp": "map/buildings/order-stall.webp",
	"plot-empty.webp": "map/plot-empty.webp",
	"props/carrot_basket_1.webp": "map/props/carrot_basket_1.webp",
	"props/crops_sign_1.webp": "map/props/crops_sign.webp",
	"props/empty_sack_1.webp": "map/props/empty_sack.webp",
	"props/feed_trough_1.webp": "map/animals/feed_trough.webp",
	"props/filled_sack_1.webp": "icons/feed/chicken-feed.webp",
	"props/grain_bin_1.webp": "map/buildings/silo.webp",
	"props/handcart_1.webp": "map/props/handcart.webp",
	"props/hay_bale_1.webp": "icons/feed/cow-feed.webp",
	"props/hay_storehouse_2.webp": "map/buildings/dairy-stable.webp",
	"props/haystack_1.webp": "map/animals/haystack.webp",
	"props/lettuce_crate_1.webp": "map/props/lettuce_crate.webp",
	"props/manure_pile_1.webp": "map/animals/manure_pile.webp",
	"props/milk.webp": "icons/goods/milk.webp",
	"props/milk_can_1.webp": "icons/goods/milk_pail.webp",
	"props/onion_sack_1.webp": "map/props/onion_sack.webp",
	"props/pitchfork.webp": "cursor/harvest.webp",
	"props/pitchfork_1.webp": "map/props/pitchfork.webp",
	"props/scarecrow_1.webp": "map/props/scarecrow.webp",
	"props/stone_1.webp": "map/props/stone_1.webp",
	"props/stone_2.webp": "map/props/stone_2.webp",
	"props/stone_3.webp": "map/props/stone_3.webp",
	"props/stone_4.webp": "map/props/stone_4.webp",
	"props/stone_5.webp": "map/props/stone_5.webp",
	"props/stone_wall_corner_1.webp": "map/props/stone_wall_corner_1.webp",
	"props/stone_wall_straight_1.webp": "map/props/stone_wall_straight_1.webp",
	"props/straw_cart_1.webp": "map/props/straw_cart.webp",
	"props/tree_1.webp": "map/props/tree_1.webp",
	"props/tree_2.webp": "map/props/tree_2.webp",
	"props/tree_3.webp": "map/props/tree_3.webp",
	"props/tree_4.webp": "map/props/tree_4.webp",
	"props/tree_6.webp": "map/props/tree_6.webp",
	"props/tree_7.webp": "map/props/tree_7.webp",
	"props/tree_8.webp": "map/props/tree_8.webp",
	"props/wash_tub_1.webp": "map/props/wash_tub.webp",
	"props/water_tank_1.webp": "map/props/water_tank.webp",
	"props/water_well_1.webp": "map/props/water_well.webp",
	"props/wood_bench_1.webp": "map/props/wood_bench.webp",
	"props/wooden_fence_1.webp": "map/props/wooden_fence_1.webp",
	"roads/road_cobblestone_corner_nw_ne_1.webp":
		"map/roads/cobblestone/road_cobblestone_corner_nw_ne_1.webp",
	"roads/road_cobblestone_corner_se_ne_1.webp":
		"map/roads/cobblestone/road_cobblestone_corner_se_ne_1.webp",
	"roads/road_cobblestone_end_se_1.webp": "map/roads/cobblestone/road_cobblestone_end_se_1.webp",
	"roads/road_cobblestone_end_sw_1.webp": "map/roads/cobblestone/road_cobblestone_end_sw_1.webp",
	"roads/road_cobblestone_junction_t_nw_ne_sw_1.webp":
		"map/roads/cobblestone/road_cobblestone_junction_t_nw_ne_sw_1.webp",
	"roads/road_cobblestone_junction_t_nw_se_ne_1.webp":
		"map/roads/cobblestone/road_cobblestone_junction_t_nw_se_ne_1.webp",
	"roads/road_cobblestone_junction_t_nw_se_sw_1.webp":
		"map/roads/cobblestone/road_cobblestone_junction_t_nw_se_sw_1.webp",
	"roads/road_cobblestone_surface_1.webp": "map/roads/cobblestone/road_cobblestone_surface_1.webp",
	"roads/road_dirt_brown_corner_nw_ne_1.webp":
		"map/roads/dirt_brown/road_dirt_brown_corner_nw_ne_1.webp",
	"roads/road_dirt_brown_corner_nw_sw_1.webp":
		"map/roads/dirt_brown/road_dirt_brown_corner_nw_sw_1.webp",
	"roads/road_dirt_brown_corner_se_ne_1.webp":
		"map/roads/dirt_brown/road_dirt_brown_corner_se_ne_1.webp",
	"roads/road_dirt_brown_corner_se_sw_1.webp":
		"map/roads/dirt_brown/road_dirt_brown_corner_se_sw_1.webp",
	"roads/road_dirt_brown_junction_t_nw_ne_sw_1.webp":
		"map/roads/dirt_brown/road_dirt_brown_junction_t_nw_ne_sw_1.webp",
	"roads/road_dirt_brown_junction_t_se_ne_sw_1.webp":
		"map/roads/dirt_brown/road_dirt_brown_junction_t_se_ne_sw_1.webp",
	"roads/road_dirt_brown_surface_1.webp": "map/roads/dirt_brown/road_dirt_brown_surface_1.webp",
	"roads/road_dirt_yellow_corner_nw_ne_1.webp":
		"map/roads/dirt_yellow/road_dirt_yellow_corner_nw_ne_1.webp",
	"roads/road_dirt_yellow_corner_nw_sw_1.webp":
		"map/roads/dirt_yellow/road_dirt_yellow_corner_nw_sw_1.webp",
	"roads/road_dirt_yellow_corner_se_ne_1.webp":
		"map/roads/dirt_yellow/road_dirt_yellow_corner_se_ne_1.webp",
	"roads/road_dirt_yellow_corner_se_sw_1.webp":
		"map/roads/dirt_yellow/road_dirt_yellow_corner_se_sw_1.webp",
	"roads/road_dirt_yellow_surface_1.webp": "map/roads/dirt_yellow/road_dirt_yellow_surface_1.webp",
	"roads/road_stepping_stone_corner_nw_ne_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_corner_nw_ne_1.webp",
	"roads/road_stepping_stone_corner_se_sw_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_corner_se_sw_1.webp",
	"roads/road_stepping_stone_end_ne_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_end_ne_1.webp",
	"roads/road_stepping_stone_end_nw_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_end_nw_1.webp",
	"roads/road_stepping_stone_end_se_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_end_se_1.webp",
	"roads/road_stepping_stone_end_sw_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_end_sw_1.webp",
	"roads/road_stepping_stone_straight_ne_sw_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_straight_ne_sw_1.webp",
	"roads/road_stepping_stone_straight_nw_se_1.webp":
		"map/roads/stepping_stone/road_stepping_stone_straight_nw_se_1.webp",
	"roads/road_terracotta_corner_nw_ne_1.webp":
		"map/roads/terracotta/road_terracotta_corner_nw_ne_1.webp",
	"roads/road_terracotta_corner_nw_sw_1.webp":
		"map/roads/terracotta/road_terracotta_corner_nw_sw_1.webp",
	"roads/road_terracotta_corner_se_ne_1.webp":
		"map/roads/terracotta/road_terracotta_corner_se_ne_1.webp",
	"roads/road_terracotta_corner_se_sw_1.webp":
		"map/roads/terracotta/road_terracotta_corner_se_sw_1.webp",
	"roads/road_terracotta_junction_t_nw_ne_sw_1.webp":
		"map/roads/terracotta/road_terracotta_junction_t_nw_ne_sw_1.webp",
	"roads/road_terracotta_junction_t_nw_se_ne_1.webp":
		"map/roads/terracotta/road_terracotta_junction_t_nw_se_ne_1.webp",
	"roads/road_terracotta_surface_1.webp": "map/roads/terracotta/road_terracotta_surface_1.webp",
	"roads/road_wood_corner_nw_ne_1.webp": "map/roads/wood/road_wood_corner_nw_ne_1.webp",
	"roads/road_wood_corner_nw_sw_1.webp": "map/roads/wood/road_wood_corner_nw_sw_1.webp",
	"roads/road_wood_corner_se_ne_1.webp": "map/roads/wood/road_wood_corner_se_ne_1.webp",
	"roads/road_wood_corner_se_sw_1.webp": "map/roads/wood/road_wood_corner_se_sw_1.webp",
	"roads/road_wood_junction_t_nw_ne_sw_1.webp":
		"map/roads/wood/road_wood_junction_t_nw_ne_sw_1.webp",
	"roads/road_wood_junction_t_nw_se_ne_1.webp":
		"map/roads/wood/road_wood_junction_t_nw_se_ne_1.webp",
	"roads/road_wood_junction_t_nw_se_sw_1.webp":
		"map/roads/wood/road_wood_junction_t_nw_se_sw_1.webp",
	"roads/road_wood_junction_t_se_ne_sw_1.webp":
		"map/roads/wood/road_wood_junction_t_se_ne_sw_1.webp",
	"roads/road_wood_surface_1.webp": "map/roads/wood/road_wood_surface_1.webp",
	"silo.webp": "map/buildings/silo.webp",
	"strawberries-1.webp": "map/crops/strawberries/1.webp",
	"strawberries-2.webp": "map/crops/strawberries/2.webp",
	"strawberries-3.webp": "map/crops/strawberries/3.webp",
	"strawberries.webp": "icons/harvest/strawberries.webp",
	"strawberry-cake.webp": "icons/goods/strawberry-cake.webp",
	"upgrade.webp": "icons/upgrade.webp",
	"veggie-crate.webp": "icons/order-board.webp",
	"wheat-1.webp": "map/crops/wheat/1.webp",
	"wheat-2.webp": "map/crops/wheat/2.webp",
	"wheat-3.webp": "map/crops/wheat/3.webp",
	"wheat.webp": "icons/harvest/wheat.webp",
	"xp.webp": "icons/xp.webp",
};
