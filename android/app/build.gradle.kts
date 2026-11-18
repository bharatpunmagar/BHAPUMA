plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
}

val roshniAppUrl =
  System.getenv("ROSHNI_APP_URL")?.takeIf { it.isNotBlank() }
    ?: "https://ais-pre-xo36l7wzd24nc4jl3auobi-414049238593.asia-northeast1.run.app"

android {
  namespace = "com.bhapuma.roshni"
  compileSdk = 34

  defaultConfig {
    applicationId = "com.bhapuma.roshni"
    minSdk = 24
    targetSdk = 34
    versionCode = 5256
    versionName = "5.2.56"
    buildConfigField("String", "ROSHNI_APP_URL", "\"$roshniAppUrl\"")
  }

  signingConfigs {
    create("release") {
      val ksPath = System.getenv("KEYSTORE_FILE")
      if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
        storeFile = file(ksPath)
        storePassword = System.getenv("KEYSTORE_PASSWORD") ?: "bhapuma_roshni"
        keyAlias = System.getenv("KEY_ALIAS") ?: "roshni"
        keyPassword = System.getenv("KEY_PASSWORD") ?: "bhapuma_roshni"
      }
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      val ksPath = System.getenv("KEYSTORE_FILE")
      if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
        signingConfig = signingConfigs.getByName("release")
      }
      proguardFiles(
        getDefaultProguardFile("proguard-android-optimize.txt"),
        "proguard-rules.pro"
      )
    }
    debug {
      applicationIdSuffix = ".debug"
      versionNameSuffix = "-debug"
    }
  }

  buildFeatures {
    buildConfig = true
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  kotlinOptions {
    jvmTarget = "17"
  }
}

dependencies {
  implementation("androidx.core:core-ktx:1.13.1")
  implementation("androidx.appcompat:appcompat:1.7.0")
  implementation("androidx.activity:activity-ktx:1.9.2")
}
