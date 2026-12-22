extends Node

const SAVE_PATH := "user://threshold_campaign.cfg"

var current_chapter: int = 0
var highest_unlocked_chapter: int = 0
var completed_objectives: Dictionary = {}
var total_clears: int = 0
var best_clear_time: float = 0.0
var chapter_started_at: int = 0

func _ready() -> void:
	load_progress()

func begin_new_game() -> void:
	current_chapter = 0
	highest_unlocked_chapter = 0
	completed_objectives.clear()
	total_clears = 0
	best_clear_time = 0.0
	chapter_started_at = Time.get_ticks_msec()
	save_progress()

func start_chapter(index: int) -> void:
	current_chapter = clampi(index, 0, CampaignData.CHAPTERS.size() - 1)
	completed_objectives.clear()
	chapter_started_at = Time.get_ticks_msec()
	save_progress()

func is_objective_complete(objective_id: String) -> bool:
	return bool(completed_objectives.get(objective_id, false))

func complete_objective(objective_id: String) -> void:
	if completed_objectives.get(objective_id, false):
		return
	completed_objectives[objective_id] = true
	save_progress()

func completed_count() -> int:
	var count := 0
	for value in completed_objectives.values():
		if value:
			count += 1
	return count

func chapter_is_complete() -> bool:
	return completed_count() >= CampaignData.get_chapter(current_chapter).objectives.size()

func advance_chapter() -> bool:
	if not chapter_is_complete():
		return false
	if current_chapter >= CampaignData.CHAPTERS.size() - 1:
		total_clears += 1
		var elapsed := float(Time.get_ticks_msec() - chapter_started_at) / 1000.0
		if best_clear_time <= 0.0 or elapsed < best_clear_time:
			best_clear_time = elapsed
		save_progress()
		return false
	current_chapter += 1
	highest_unlocked_chapter = maxi(highest_unlocked_chapter, current_chapter)
	completed_objectives.clear()
	chapter_started_at = Time.get_ticks_msec()
	save_progress()
	return true

func save_progress() -> void:
	var config := ConfigFile.new()
	config.set_value("campaign", "current_chapter", current_chapter)
	config.set_value("campaign", "highest_unlocked_chapter", highest_unlocked_chapter)
	config.set_value("campaign", "completed_objectives", completed_objectives)
	config.set_value("campaign", "total_clears", total_clears)
	config.set_value("campaign", "best_clear_time", best_clear_time)
	config.save(SAVE_PATH)

func load_progress() -> void:
	var config := ConfigFile.new()
	if config.load(SAVE_PATH) != OK:
		return
	current_chapter = clampi(int(config.get_value("campaign", "current_chapter", 0)), 0, CampaignData.CHAPTERS.size() - 1)
	highest_unlocked_chapter = clampi(int(config.get_value("campaign", "highest_unlocked_chapter", 0)), 0, CampaignData.CHAPTERS.size() - 1)
	completed_objectives = config.get_value("campaign", "completed_objectives", {})
	total_clears = int(config.get_value("campaign", "total_clears", 0))
	best_clear_time = float(config.get_value("campaign", "best_clear_time", 0.0))
