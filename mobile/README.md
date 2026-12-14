# Đóng gói GopChat thành App iOS / Android

Thư mục này giải thích cách đóng gói giao diện GopChat (bản PWA) thành ứng dụng cài lên điện thoại bằng **Capacitor 6**.

## 1. Yêu cầu

| Nền tảng | Cần gì |
|---|---|
| Toàn bộ | Node.js >= 22.5, npm |
| iOS | macOS + Xcode 15+, CocoaPods (`sudo gem install cocoapods`) |
| Android | JDK 17, Android Studio (SDK 34/35) |

> Không có máy Mac? Dùng **GitHub Actions** trong `.github/workflows/build-mobile.yml` — tự build file `.ipa` (unsigned) trên máy chủ macOS của GitHub, tải về cài bằng AltStore / Sideloadly / TrollStore.

## 2. Chuẩn bị

```bash
npm install
cp .env.example .env        # nếu chưa có
```

Trong `.env`, đặt `PUBLIC_URL` là địa chỉ máy chủ thật:

```env
PUBLIC_URL=https://gopchat.ap.vn
```

App di động sẽ gọi API tới địa chỉ này. Nếu chưa cấu hình, lần đầu mở app hãy bấm **“Cấu hình máy chủ”** ở màn hình đăng nhập và nhập `https://ten-mien-cua-ban`.

## 3. iOS

```bash
npx cap add ios
npx cap sync ios
npx cap open ios
```

Trong Xcode:
1. Chọn target **App** → tab **Signing & Capabilities**.
2. Chọn **Team** (Apple ID cá nhân hoặc tài khoản Developer).
3. Đổi **Bundle Identifier** nếu cần (mặc định `vn.gopchat.app`).
4. Cắm iPhone → bấm **Run** (⌘R).

### Xuất file .ipa (unsigned) bằng dòng lệnh

```bash
cd ios/App
xcodebuild -workspace App.xcworkspace -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' \
  -archivePath build/GopChat.xcarchive \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build

mkdir -p Payload
cp -R build/GopChat.xcarchive/Products/Applications/App.app Payload/
zip -qry GopChat-unsigned.ipa Payload
```

File `GopChat-unsigned.ipa` cài được bằng **AltStore**, **Sideloadly**, **TrollStore** (máy jailbreak) hoặc ký lại bằng tài khoản Developer.

## 4. Android

```bash
npx cap add android
npx cap sync android
npx cap open android
```

Trong Android Studio: **Build → Build Bundle(s)/APK(s) → Build APK(s)**.

Hoặc bằng dòng lệnh:

```bash
cd android
chmod +x ./gradlew
./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

### Ký bản phát hành (release)

```bash
keytool -genkey -v -keystore gopchat-release.keystore -alias gopchat \
  -keyalg RSA -keysize 2048 -validity 10000
```

Tạo `android/key.properties`:

```properties
storePassword=MAT_KHAU
keyPassword=MAT_KHAU
keyAlias=gopchat
storeFile=../gopchat-release.keystore
```

Sửa `android/app/build.gradle` để dùng `signingConfigs.release`, sau đó:

```bash
cd android && ./gradlew assembleRelease
```

## 5. Build tự động trên GitHub

1. Đẩy project lên GitHub.
2. Vào tab **Actions** → chọn workflow **Build GopChat (Web + iOS + Android)** → **Run workflow**.
3. Sau ~10 phút, tải artifact:
   - `gopchat-web` – bản web tĩnh (PWA)
   - `gopchat-android-apk` – file `.apk` cài trực tiếp
   - `gopchat-ios-ipa` – file `.ipa` (unsigned)

## 6. Cập nhật giao diện sau khi sửa code

```bash
npx cap sync          # copy bản mới trong public/ vào ios/ và android/
```

## 7. Lưu ý quan trọng

- Ứng dụng di động **không chứa API key** nào. Mọi khóa nằm trên máy chủ.
- App cần kết nối tới máy chủ GopChat (PC/NAS của bạn). Nếu máy chủ trong LAN, điện thoại phải cùng mạng hoặc dùng VPN/tunnel.
- Không đổi `appId` sau khi đã phát hành lên App Store (phải tạo app mới).
- Push notification trên iOS cần Apple Developer Program và cấu hình APNs — xem tài liệu Capacitor Push Notifications.
