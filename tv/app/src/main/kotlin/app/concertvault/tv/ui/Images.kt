package app.concertvault.tv.ui

import android.content.Context
import androidx.compose.runtime.staticCompositionLocalOf
import app.concertvault.tv.data.Api
import app.concertvault.tv.data.httpClient
import coil3.ImageLoader
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade

/** Coil loader whose requests carry this TV's token (artwork is behind the same auth as the API). */
fun imageLoaderFor(context: Context, api: Api): ImageLoader {
    val client = httpClient.newBuilder()
        .addInterceptor { chain ->
            val builder = chain.request().newBuilder()
            api.authHeader.forEach { (k, v) -> builder.header(k, v) }
            chain.proceed(builder.build())
        }
        .build()
    return ImageLoader.Builder(context)
        .components { add(OkHttpNetworkFetcherFactory(callFactory = { client })) }
        .crossfade(true)
        .build()
}

/** The API (for URLs) and image loader of the paired Mac, for screens deep in the tree. */
data class Backend(val api: Api, val images: ImageLoader)

val LocalBackend = staticCompositionLocalOf<Backend> { error("No backend: the app isn't paired") }
