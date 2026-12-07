package com.sacredspace.ar

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * Zero-asset PCM AudioTrack synthesizer for traditional Vedic temple acoustics:
 * - Heavy bronze hand-bell (Ghanti)
 * - Two-tone Japa round completion chime
 * - Gentle wooden Tulsi bead click
 * - Continuous C# (Sa = 138.59 Hz) Tanpura drone
 */
class SacredAudio {
    private val sampleRate = 44100

    @Volatile
    var soundEnabled: Boolean = true

    @Volatile
    var tanpuraActive: Boolean = false
        private set

    private var tanpuraThread: Thread? = null

    fun playTempleBell() {
        if (!soundEnabled) return
        val freqs = doubleArrayOf(587.33, 588.9, 1174.66, 1177.1, 1760.0, 2349.3, 3218.5)
        val amps = doubleArrayOf(0.24, 0.14, 0.28, 0.15, 0.14, 0.12, 0.08)
        val decays = doubleArrayOf(1.1, 1.2, 1.35, 1.4, 1.9, 2.5, 3.8)
        playSynthesizedBuffer(durationSec = 2.8) { t ->
            var sum = 0.0
            val envAttack = minOf(1.0, t / 0.004)
            for (i in freqs.indices) {
                sum += sin(2.0 * PI * freqs[i] * t) * amps[i] * exp(-t * decays[i])
            }
            sum * envAttack * 0.65
        }
    }

    fun playRoundChime() {
        if (!soundEnabled) return
        playSynthesizedBuffer(durationSec = 2.4) { t ->
            var sum = 0.0
            // Note 1: C#5 (554.37 Hz)
            val env1 = minOf(1.0, t / 0.008) * exp(-t * 1.8)
            sum += (sin(2.0 * PI * 554.37 * t) * 0.45 + sin(2.0 * PI * 1109.0 * t) * 0.15) * env1
            // Note 2: G#5 (830.61 Hz) after 160ms
            if (t >= 0.16) {
                val t2 = t - 0.16
                val env2 = minOf(1.0, t2 / 0.008) * exp(-t2 * 1.4)
                sum += (sin(2.0 * PI * 830.61 * t2) * 0.5 + sin(2.0 * PI * 1661.2 * t2) * 0.16) * env2
            }
            sum * 0.55
        }
    }

    fun playBeadTick() {
        if (!soundEnabled) return
        playSynthesizedBuffer(durationSec = 0.045) { t ->
            val env = exp(-t * 95.0)
            val freq = 380.0 - t * 2200.0
            sin(2.0 * PI * maxOf(140.0, freq) * t) * env * 0.25
        }
    }

    fun toggleTanpura(): Boolean {
        if (tanpuraActive) {
            stopTanpura()
            return false
        }
        startTanpura()
        return true
    }

    fun startTanpura() {
        if (tanpuraActive || !soundEnabled) return
        tanpuraActive = true
        tanpuraThread = thread(isDaemon = true, name = "TanpuraDrone") {
            val cycleSamples = (sampleRate * 4.6).toInt()
            val pcm = ShortArray(cycleSamples)
            val strings = doubleArrayOf(207.65, 277.18, 277.18, 138.59) // Pa - Sa' - Sa' - Sa (C#)
            val stepSec = 4.6 / 4.0

            for (n in 0 until cycleSamples) {
                val t = n.toDouble() / sampleRate
                // Warm foundational drone bed
                var sample = sin(2.0 * PI * 69.30 * t) * 0.16 +
                    sin(2.0 * PI * 138.59 * t) * 0.14 +
                    sin(2.0 * PI * 207.65 * t) * 0.08
                // Rhythmic 4-string plucks
                for (s in 0 until 4) {
                    val localT = (t - s * stepSec + 4.6) % 4.6
                    val env = minOf(1.0, localT / 0.16) * exp(-localT * 1.15)
                    val f = strings[s]
                    sample += (sin(2.0 * PI * f * localT) * 0.16 +
                        sin(2.0 * PI * f * 2.001 * localT) * 0.07) * env
                }
                val clamped = (sample * 0.45).coerceIn(-0.95, 0.95)
                pcm[n] = (clamped * Short.MAX_VALUE).toInt().toShort()
            }

            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(pcm.size * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()

            try {
                track.write(pcm, 0, pcm.size)
                track.setLoopPoints(0, pcm.size, -1)
                track.play()
                while (tanpuraActive && soundEnabled) {
                    Thread.sleep(150)
                }
            } catch (_: InterruptedException) {
            } finally {
                try {
                    track.stop()
                    track.release()
                } catch (_: Exception) {
                }
            }
        }
    }

    fun stopTanpura() {
        tanpuraActive = false
        tanpuraThread?.interrupt()
        tanpuraThread = null
    }

    private fun playSynthesizedBuffer(durationSec: Double, generator: (Double) -> Double) {
        thread(isDaemon = true) {
            val count = (sampleRate * durationSec).toInt()
            val pcm = ShortArray(count)
            for (i in 0 until count) {
                val s = generator(i.toDouble() / sampleRate).coerceIn(-0.98, 0.98)
                pcm[i] = (s * Short.MAX_VALUE).toInt().toShort()
            }
            val minBuf = AudioTrack.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            )
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(maxOf(minBuf, pcm.size * 2))
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()

            try {
                track.write(pcm, 0, pcm.size)
                track.play()
                Thread.sleep((durationSec * 1000).toLong() + 120)
            } catch (_: Exception) {
            } finally {
                try {
                    track.stop()
                    track.release()
                } catch (_: Exception) {
                }
            }
        }
    }
}
