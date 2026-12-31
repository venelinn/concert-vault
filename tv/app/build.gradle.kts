import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// Signing key lives outside the repo (FR-022): tv/local.properties (git-ignored) points to it.
//   signing.storeFile=/Users/<you>/.android/concert-vault.jks
//   signing.storePassword=…   signing.keyAlias=concert-vault   signing.keyPassword=…
// Without it, release builds fall back to the debug key so `pnpm tv:install` still works.
val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "app.concertvault.tv"
    // Compose 1.13 needs a 37.x minor SDK to compile against; targetSdk stays 37.
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        applicationId = "app.concertvault.tv"
        minSdk = 28
        targetSdk = 37
        // Bump with every install that changes the icon or banner: Google TV caches them per version.
        versionCode = 89
        versionName = "0.24.0"
        // Lookup keys built into the app (like Jellyfin's), from tv/local.properties (never committed): a key
        // typed on a TV wins. They end up in the APK, so they are as public as the APK (constitution 3.13.0).
        buildConfigField("String", "TMDB_KEY", "\"${localProps.getProperty("lookups.tmdbKey", "").trim()}\"")
        buildConfigField("String", "FANART_KEY", "\"${localProps.getProperty("lookups.fanartKey", "").trim()}\"")
    }

    signingConfigs {
        val store = localProps.getProperty("signing.storeFile")
        if (store != null) {
            create("release") {
                storeFile = file(store)
                storePassword = localProps.getProperty("signing.storePassword")
                keyAlias = localProps.getProperty("signing.keyAlias")
                keyPassword = localProps.getProperty("signing.keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // R8 shrinks and optimizes; Compose is much faster this way than in a debug build.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
    implementation(libs.tv.material)
    implementation(libs.activity.compose)
    implementation(libs.navigation.compose)

    implementation(libs.media3.exoplayer)
    implementation(libs.media3.ui)
    implementation(libs.media3.datasource.okhttp)
    implementation(libs.media3.ffmpeg.decoder)

    implementation(libs.okhttp)
    implementation(libs.coil.compose)
    // Installs the libraries' baseline profiles (Compose ships them), so their code is compiled ahead of time.
    implementation(libs.profileinstaller)
    implementation(libs.smbj)
    implementation(libs.smbj.rpc) { exclude(group = "com.hierynomus", module = "smbj") }
    implementation(libs.coil.network.okhttp)
    implementation(libs.serialization.json)
    implementation(libs.datastore.preferences)

    testImplementation(libs.junit)
}

// Shared fixtures at the repository root (song keys, scanner golden cases, spec 005): a change there
// re-runs the unit tests that read them, instead of Gradle calling the tests up to date.
tasks.withType<Test>().configureEach {
    inputs.dir(rootProject.file("../tests/fixtures")).withPropertyName("sharedFixtures").withPathSensitivity(PathSensitivity.RELATIVE)
}
