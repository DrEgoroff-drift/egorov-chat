fn main() {
    let commands = tauri_build::AppManifest::new().commands(&[
        "open_pet", "return_pet", "ping_ready", "resize_pet", "close_pet", "arm_pet_lens", "move_pet_lens", "drop_pet_lens",
        "configure_pet", "set_pet_shortcut", "test_pet_shortcut", "test_pet_state",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands)).expect("Tauri ACL");
}
