fn main() {
    tauri_plugin::Builder::new(&["share_text", "share_pdf"])
        .android_path("android")
        .ios_path("ios")
        .build();
}
