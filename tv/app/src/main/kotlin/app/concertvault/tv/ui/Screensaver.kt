package app.concertvault.tv.ui

import app.concertvault.tv.data.prettyDate
import java.text.SimpleDateFormat
import java.util.Locale
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.animation.core.Animatable
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.Ambient
import app.concertvault.tv.data.sameShow
import app.concertvault.tv.data.search.IndexConcert
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import kotlinx.coroutines.delay
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Date

/** How long each concert stays on screen. */
private const val SLIDE_MS = 20_000L
private const val FADE_MS = 1_800

/** Left and right on the remote while the screensaver shows: one concert back or forward. */
class ScreensaverSteps {
    internal val requests = Channel<Int>(capacity = 8)
    fun step(by: Int) { requests.trySend(by) }
}

/**
 * The screensaver (spec 008), like Google TV's ambient mode: one concert's backdrop at a time, slowly
 * drifting, with what it is and how it sounds, and the time. Keys are handled by the caller (left and
 * right step through [steps], OK opens the concert shown, Play plays it, any other key leaves); [onShowing] reports the concert on screen.
 * [hint] replaces the key hint (over a paused concert: where it stopped and how to go back).
 */
@Composable
fun Screensaver(concerts: List<IndexConcert>, steps: ScreensaverSteps, clock: Boolean, shade: Boolean, hint: String? = null, onShowing: (IndexConcert) -> Unit) {
    val backend = LocalBackend.current
    val context = LocalContext.current
    var index by remember { mutableIntStateOf(0) }
    val current = concerts[index % concerts.size]
    LaunchedEffect(current.id) { onShowing(current) }
    LaunchedEffect(concerts) {
        while (steps.requests.tryReceive().isSuccess) Unit // nothing left over from the last time it showed
        while (true) {
            // Fetch the next picture while this one shows, so the change is a clean fade.
            val next = concerts[(index + 1) % concerts.size]
            next.ambient?.let { backend.images.enqueue(ImageRequest.Builder(context).data(backend.api.resolve(it)).build()) }
            // A step from the remote moves at once and the next concert again gets its full time.
            val by = withTimeoutOrNull(SLIDE_MS) { steps.requests.receive() } ?: 1
            index = (index + by).mod(concerts.size)
        }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AnimatedContent(
            targetState = current,
            transitionSpec = { fadeIn(tween(FADE_MS)) togetherWith fadeOut(tween(FADE_MS)) },
            contentKey = { it.id },
            label = "screensaver",
        ) { concert ->
            Slide(concert, index, shade, hint)
        }
        if (clock) Clock(Modifier.align(Alignment.BottomEnd).padding(end = 56.dp, bottom = 40.dp))
    }
}

@Composable
private fun Slide(concert: IndexConcert, n: Int, shade: Boolean, hint: String?) {
    val backend = LocalBackend.current
    // Ken Burns: a slow zoom, panning one way or the other per slide.
    val drift = remember { Animatable(0f) }
    LaunchedEffect(Unit) { drift.animateTo(1f, tween((SLIDE_MS + FADE_MS * 2).toInt(), easing = LinearEasing)) }
    // Fixed when the slide appears: the outgoing slide must keep its direction while it fades out
    // (reading the live counter flipped it at the change, a jump sideways).
    val dir = remember { if (n % 2 == 0) 1f else -1f }
    Box(Modifier.fillMaxSize()) {
        AsyncImage(
            model = concert.ambient?.let(backend.api::resolve),
            imageLoader = backend.images,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize().clipToBounds().graphicsLayer {
                val s = 1.04f + 0.08f * drift.value
                scaleX = s
                scaleY = s
                translationX = dir * (drift.value - 0.5f) * size.width * 0.03f
            },
        )
        // Optional shade so the text and the clock stay readable: the bottom 40%, 75% dark at the edge
        // fading to clear (eased, so it has no visible top line).
        if (shade) Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.6f to Color.Transparent, 0.8f to Color.Black.copy(alpha = 0.4f), 1f to Color.Black.copy(alpha = 0.75f))))
        Details(concert, hint, Modifier.align(Alignment.BottomStart).padding(start = 56.dp, bottom = 44.dp))
    }
}

/** The web's `isVarious`: the artist is "Various Artists" (case, accents and punctuation aside). */
private fun isVarious(artist: String?): Boolean =
    artist != null && java.text.Normalizer.normalize(artist, java.text.Normalizer.Form.NFKD).replace(Regex("\\p{M}"), "").lowercase().replace(Regex("[^a-z0-9]+"), " ").trim() == "various artists"

@Composable
private fun Details(concert: IndexConcert, hint: String?, modifier: Modifier) {
    val backend = LocalBackend.current
    val show = concert.title ?: concert.venue
    val place = concert.venue?.takeIf { t -> concert.title != null && !sameShow(t, concert.title) }
    val meta = listOfNotNull(concert.date.prettyDate(), listOfNotNull(place, concert.city).joinToString(", ").ifBlank { null }).joinToString(" · ")
    val tagLabels = mapOf(
        "immersive" to stringResource(R.string.screensaver_sound_immersive),
        "lossless" to stringResource(R.string.screensaver_sound_lossless),
        "hires" to stringResource(R.string.screensaver_sound_hires),
        "stereo" to stringResource(R.string.screensaver_sound_stereo),
    )
    // The picture tier (4K · HD · SD, as on the cards), then the best of the sound (spec 008 FR-003).
    val badges = listOfNotNull(concert.quality, Ambient.bestSound(concert) { tagLabels[it] })
    Column(modifier.widthIn(max = 560.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        val logo = concert.logo
        // A logo file that isn't on the TV yet (mid-sync) shows the band's name instead.
        var logoFailed by remember(logo) { mutableStateOf(false) }
        if (logo != null && !logoFailed) {
            AsyncImage(
                model = backend.api.resolve(logo),
                imageLoader = backend.images,
                contentDescription = concert.artist,
                contentScale = ContentScale.Fit,
                alignment = Alignment.CenterStart,
                modifier = Modifier.height(72.dp).widthIn(max = 320.dp).padding(vertical = 4.dp),
                onError = { logoFailed = true },
            )
        }
        // "Various Artists" says little: the show's title becomes the heading and the artist line goes under it (as on the web).
        val swap = (logo == null || logoFailed) && show != null && isVarious(concert.artist)
        if (logo == null || logoFailed) {
            Text((if (swap) show else concert.artist ?: show).orEmpty(), style = MaterialTheme.typography.displaySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        val subtitle = if (swap) concert.artist else show?.takeIf { it != concert.artist }
        if (subtitle != null) {
            Text(subtitle, style = MaterialTheme.typography.titleMedium, color = Palette.Text.copy(alpha = 0.75f), maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        // Date, place and sound on one line.
        if (meta.isNotBlank() || badges.isNotEmpty()) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (meta.isNotBlank()) Text(meta, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false).padding(end = 4.dp))
                for (b in badges) {
                    Text(
                        b,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.border(1.dp, Palette.Text.copy(alpha = 0.45f), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }
        }
        Text(hint ?: stringResource(R.string.screensaver_hint), style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, modifier = Modifier.padding(top = 10.dp))
    }
}

@Composable
private fun Clock(modifier: Modifier) {
    var now by remember { mutableStateOf(Date()) }
    LaunchedEffect(Unit) {
        while (true) {
            now = Date()
            delay(60_000L - System.currentTimeMillis() % 60_000L)
        }
    }
    Text(remember { SimpleDateFormat("HH:mm", Locale.getDefault()) }.format(now), style = MaterialTheme.typography.displaySmall.copy(fontWeight = FontWeight.Light), color = Palette.Text.copy(alpha = 0.9f), modifier = modifier)
}
