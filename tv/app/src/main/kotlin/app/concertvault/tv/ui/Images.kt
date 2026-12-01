package app.concertvault.tv.ui

import android.content.Context
import androidx.compose.runtime.staticCompositionLocalOf
import app.concertvault.tv.data.CatalogSource
import app.concertvault.tv.data.httpClient
import coil3.ImageLoader
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade

/** Coil loader whose requests carry this TV's token (artwork is behind the same auth as the API). */
fun imageLoaderFor(context: Context, api: CatalogSource): ImageLoader {
    val client = httpClient.newBuilder()
        .addInterceptor { chain ->
            val builder = chain.request().newBuilder()
            api.authFor(chain.request().url.toString()).forEach { (k, v) -> builder.header(k, v) }
            chain.proceed(builder.build())
        }
        .build()
    return ImageLoader.Builder(context)
        .components { add(OkHttpNetworkFetcherFactory(callFactory = { client })) }
        .crossfade(true)
        .build()
}

/** The catalog source (the paired Mac or the NAS copy) and its image loader, for screens deep in the tree. */
data class Backend(val api: CatalogSource, val images: ImageLoader)

val LocalBackend = staticCompositionLocalOf<Backend> { error("No backend: the app isn't paired") }
