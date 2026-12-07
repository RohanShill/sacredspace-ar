package com.sacredspace.ar

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

data class JapaStepResult(
    val currentBead: Int,
    val mantrasInRound: Int,
    val direction: Int,
    val roundCompleted: Boolean
)

/**
 * Persists daily Japa rounds, lifetime mantras, streak, and Sacred Sumeru Inversion state
 * strictly in device-local SharedPreferences with zero external network calls.
 */
class SadhanaStore(context: Context) {
    companion object {
        const val BEADS_PER_ROUND = 108
        private const val PREFS = "sacredspace_sadhana_v1"
    }

    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val dateFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)

    var currentBead: Int = prefs.getInt("currentBead", 0)
    var mantrasInRound: Int = prefs.getInt("mantrasInRound", 0)
    var direction: Int = prefs.getInt("direction", 1)
    var todayRounds: Int = prefs.getInt("todayRounds", 0)
    var targetRounds: Int = prefs.getInt("targetRounds", 16)
    var lifetimeMantras: Int = prefs.getInt("lifetimeMantras", 0)
    var streakDays: Int = prefs.getInt("streakDays", 0)
    private var lastDate: String? = prefs.getString("lastDate", null)

    init {
        refreshDayRollover()
    }

    private fun todayKey(): String = dateFmt.format(Date())

    private fun yesterdayKey(): String {
        val cal = Calendar.getInstance()
        cal.add(Calendar.DAY_OF_YEAR, -1)
        return dateFmt.format(cal.time)
    }

    private fun refreshDayRollover() {
        val today = todayKey()
        val yesterday = yesterdayKey()
        if (lastDate != null && lastDate != today) {
            todayRounds = 0
            if (lastDate != yesterday) {
                streakDays = 0
            }
            save()
        }
    }

    private fun markTodayActive() {
        val today = todayKey()
        val yesterday = yesterdayKey()
        if (lastDate != today) {
            todayRounds = 0
            streakDays = if (lastDate == yesterday) streakDays + 1 else 1
            lastDate = today
        } else if (streakDays == 0) {
            streakDays = 1
        }
    }

    fun advanceBead(): JapaStepResult {
        markTodayActive()
        val activeDir = if (direction == -1) -1 else 1

        if (mantrasInRound == 0 || mantrasInRound >= BEADS_PER_ROUND) {
            currentBead = if (activeDir == 1) 0 else BEADS_PER_ROUND - 1
            mantrasInRound = 1
        } else {
            currentBead = (currentBead + activeDir).coerceIn(0, BEADS_PER_ROUND - 1)
            mantrasInRound += 1
        }

        lifetimeMantras += 1

        val completed = mantrasInRound >= BEADS_PER_ROUND
        if (completed) {
            todayRounds += 1
            direction = if (activeDir == 1) -1 else 1
        }

        save()
        return JapaStepResult(currentBead, mantrasInRound, direction, completed)
    }

    fun resetCurrentRound() {
        mantrasInRound = 0
        currentBead = if (direction == 1) 0 else BEADS_PER_ROUND - 1
        save()
    }

    private fun save() {
        prefs.edit()
            .putInt("currentBead", currentBead)
            .putInt("mantrasInRound", mantrasInRound)
            .putInt("direction", direction)
            .putInt("todayRounds", todayRounds)
            .putInt("targetRounds", targetRounds)
            .putInt("lifetimeMantras", lifetimeMantras)
            .putInt("streakDays", streakDays)
            .putString("lastDate", lastDate)
            .apply()
    }
}
