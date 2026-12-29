package app.concertvault.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Border
import androidx.tv.material3.Card
import androidx.tv.material3.CardDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.TvMember
import app.concertvault.tv.data.TvMembers
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

private val PHOTO = 120.dp
private val TILE = 156.dp

/**
 * The band's members on a concert's page (spec 017): "In this concert" (the lineup on its date) or
 * "Members", as round photos with the name and, muted, what they play. Like a streaming app's cast row.
 */
@Composable
fun MembersRow(members: TvMembers, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(
            stringResource(if (members.kind == "lineup") R.string.members_in_this_concert else R.string.members_title),
            style = MaterialTheme.typography.titleSmall,
            modifier = Modifier.padding(start = 48.dp),
        )
        LazyRow(
            contentPadding = PaddingValues(horizontal = 48.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(members.list, key = { it.id }) { MemberTile(it) }
            if (members.more > 0) {
                item {
                    Box(Modifier.width(TILE).height(PHOTO), contentAlignment = Alignment.Center) {
                        Text(stringResource(R.string.members_more, members.more), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
                    }
                }
            }
        }
        if (members.list.any { it.photo != null }) {
            Text(stringResource(R.string.members_credit), style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, modifier = Modifier.padding(start = 48.dp))
        }
    }
}

@Composable
private fun MemberTile(member: TvMember) {
    val backend = LocalBackend.current
    val tint = toneColor(member.tone)
    Column(Modifier.width(TILE), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        // Focus only highlights (no person page in this version).
        Card(
            onClick = {},
            modifier = Modifier.size(PHOTO),
            shape = CardDefaults.shape(CircleShape),
            scale = CardDefaults.scale(focusedScale = 1.08f),
            border = CardDefaults.border(focusedBorder = Border(BorderStroke(3.dp, Palette.Text), shape = CircleShape)),
            colors = CardDefaults.colors(containerColor = tint.copy(alpha = 0.22f).compositeOver(Palette.SurfaceRaised)),
        ) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                if (member.photo != null) {
                    AsyncImage(
                        model = backend.api.resolve(member.photo),
                        imageLoader = backend.images,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize().background(Palette.SurfaceRaised, CircleShape),
                    )
                } else {
                    Text(member.initials, style = MaterialTheme.typography.headlineMedium, color = tint)
                }
            }
        }
        Text(
            member.name,
            style = MaterialTheme.typography.bodyMedium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 6.dp),
        )
        if (member.roles.isNotEmpty()) {
            Text(
                member.roles.joinToString(", "),
                style = MaterialTheme.typography.labelMedium,
                color = Palette.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/** The initials circle's tint (tone 1–6), the same hues as the web's `tone-tint`. */
private fun toneColor(tone: Int): Color = Color.hsl(hue = (15f + 60f * (tone.coerceIn(1, 6) - 1)) % 360f, saturation = 0.42f, lightness = 0.68f)
