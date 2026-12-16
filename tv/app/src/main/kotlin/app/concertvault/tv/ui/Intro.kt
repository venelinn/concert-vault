package app.concertvault.tv.ui

import android.media.MediaPlayer
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.height
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import app.concertvault.tv.R
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.geometry.CornerRadius
import kotlin.math.abs
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Brand mark colours (design/brand/mark.svg).
private val Light = Color(0xFFF5F5F7)
/** The logo red (the web's --brand-red). */
private val Red = Color(0xFFFF0013)

/** The waveform's bars on the SVG's 100×100 grid: left edge and height (all 8.5 wide, centred at y 50). */
private val Bars = listOf(6f to 22f, 19.5f to 42f, 33f to 64f, 45.75f to 92f, 58.5f to 64f, 72f to 42f, 85.5f to 22f)
private const val PEAK = 3

/**
 * Draws the waveform mark to fill this canvas; [level] (0…1, may overshoot) scales each bar's
 * height, or [levels] one per bar.
 */
fun DrawScope.drawWaveform(level: Float, levels: List<Float>? = null) {
    val unit = size.minDimension / 100f
    val ox = (size.width - 100 * unit) / 2
    val oy = (size.height - 100 * unit) / 2
    Bars.forEachIndexed { i, (x, h) ->
        val bh = h * unit * (levels?.get(i) ?: level)
        if (bh <= 0f) return@forEachIndexed
        val w = 8.5f * unit
        drawRoundRect(
            if (i == PEAK) Red else Light,
            topLeft = Offset(ox + x * unit, oy + 50 * unit - bh / 2),
            size = Size(w, bh),
            cornerRadius = CornerRadius(w / 2, w / 2),
        )
    }
}

private const val MIN_SHOW_MS = 1_800L

/** The web logo's hover (Logo.module.scss): each bar jumps to its own level, one after another. */
private val JumpLevels = listOf(1.7f, 0.6f, 1.25f, 0.7f, 1.25f, 0.6f, 1.7f)
private val EaseOut = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

/** The start-up sound while it plays (a player nothing refers to is collected mid-sound). */
private var sting: MediaPlayer? = null

/**
 * Opening animation on black: the waveform's bars spring up from the centre outward, the red peak
 * first, then the name fades up; while the app loads, the bars jump like the web logo on hover, bar by
 * bar, and settle again, on repeat. With [sound] (the start-up sound setting; null while settings
 * load) a short sting plays as the bars rise. It stays until [ready] (Home loaded, or pairing shown),
 * the sting has finished and at least [MIN_SHOW_MS] has passed, then calls [onDone] at once: the app
 * screen replaces it with no fade.
 */
@Composable
fun Intro(ready: Boolean, sound: Boolean?, onDone: () -> Unit) {
    val context = LocalContext.current
    val bars = remember { List(Bars.size) { Animatable(0f) } }
    val name = remember { Animatable(0f) }
    val start = remember { System.currentTimeMillis() }

    LaunchedEffect(Unit) {
        coroutineScope {
            bars.forEachIndexed { i, bar ->
                launch {
                    delay(120L + abs(i - PEAK) * 90L)
                    bar.animateTo(1f, spring(dampingRatio = 0.5f, stiffness = Spring.StiffnessMediumLow))
                }
            }
            launch { delay(750); name.animateTo(1f, tween(600, easing = FastOutSlowInEasing)) }
            // Once the bars have settled: jump and settle, bar by bar, until the app is ready.
            launch {
                delay(1_250)
                while (true) {
                    for (target in listOf(JumpLevels, List(Bars.size) { 1f })) {
                        coroutineScope {
                            bars.forEachIndexed { i, bar ->
                                launch {
                                    delay(i * 30L)
                                    bar.animateTo(target[i], tween(420, easing = EaseOut))
                                }
                            }
                        }
                        delay(140)
                    }
                    delay(220)
                }
            }
        }
    }
    // The sting, once, as the bars rise; skipped if the settings took too long to tell (it would lag).
    var played by remember { mutableStateOf(false) }
    // Until the sting has played out (or there is none): the app shows only after it.
    var soundDone by remember { mutableStateOf(false) }
    LaunchedEffect(sound) {
        if (sound == null || played) return@LaunchedEffect
        played = true
        val player = if (sound && System.currentTimeMillis() - start <= 500) MediaPlayer.create(context.applicationContext, R.raw.intro_sting) else null
        if (player == null) {
            soundDone = true
            return@LaunchedEffect
        }
        sting = player
        player.setOnCompletionListener {
            it.release()
            if (sting === it) sting = null
            soundDone = true
        }
        player.start()
        // Never kept waiting by a sound that doesn't report its end.
        delay(player.duration.coerceAtLeast(0) + 1_000L)
        soundDone = true
    }
    LaunchedEffect(ready, soundDone) {
        if (!ready || !soundDone) return@LaunchedEffect
        delay((MIN_SHOW_MS - (System.currentTimeMillis() - start)).coerceAtLeast(0))
        onDone()
    }

    Box(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(22.dp)) {
            Canvas(Modifier.size(132.dp)) { drawWaveform(1f, bars.map { it.value }) }
            // The outlined wordmark (design/brand/wordmark.svg): white letters, the dot on the "i" in red.
            Image(
                painterResource(R.drawable.wordmark),
                contentDescription = stringResource(R.string.app_name),
                modifier = Modifier.height(19.dp).graphicsLayer {
                    alpha = name.value
                    translationY = (1 - name.value) * 14.dp.toPx()
                },
            )
        }
    }
}
