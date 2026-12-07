plugins {
    id("com.android.application")
}

android {
    namespace = "com.sacredspace.ar"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.sacredspace.ar"
        minSdk = 24
        targetSdk = 35
        versionCode = 2
        versionName = "2.0.0-arcore"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlin {
        compilerOptions {
            jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
        }
    }

    androidResources {
        noCompress += listOf("glb", "gltf", "wasm")
    }
}

dependencies {
    implementation("io.github.sceneview:arsceneview:2.2.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
