# The API's JSON models are read by kotlinx.serialization; keep them whole (they are few and small).
-keep class app.concertvault.tv.data.** { *; }
-keepattributes *Annotation*, InnerClasses, Signature

# smbj (SMB2/3): its event bus (mbassador) finds handlers by annotation and reflection, and the crypto
# provider (Bouncy Castle) is looked up by name; keep them whole. slf4j has no binding on Android.
-keep class com.hierynomus.** { *; }
-keep class net.engio.mbassy.** { *; }
-keep class org.bouncycastle.** { *; }
-dontwarn org.slf4j.**
-dontwarn javax.el.**
-dontwarn org.ietf.jgss.**
-dontwarn javax.security.auth.**
-dontwarn com.hierynomus.**
-dontwarn net.engio.mbassy.**
-keep class com.rapid7.client.dcerpc.** { *; }
-dontwarn com.rapid7.**
-dontwarn com.google.errorprone.annotations.**
-dontwarn com.google.j2objc.annotations.**
-dontwarn org.checkerframework.**
-dontwarn javax.annotation.**
