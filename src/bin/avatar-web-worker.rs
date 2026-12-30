//! One stdin/stdout worker per web attempt, including any CAPTCHA retries.
use base64::{engine::general_purpose::STANDARD, Engine};
use garena_avatar_core::{change_avatar, continue_captcha, image_processing::prepare_avatar};
use serde::Deserialize;
use serde_json::json;
use std::io::{self, BufRead, Write};

#[derive(Deserialize)]
struct Start {
    account: String,
    password: String,
    image: String,
}

fn send(value: serde_json::Value) -> io::Result<()> {
    let mut out = io::stdout().lock();
    writeln!(out, "{value}")?;
    out.flush()
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let stdin = io::stdin();
    let mut lines = stdin.lock().lines();
    let Some(first) = lines.next() else { return Ok(()) };
    let start: Start = serde_json::from_str(&first?)?;
    let bytes = STANDARD.decode(&start.image)?;
    let image = match prepare_avatar(&bytes) {
        Ok(image) => image,
        Err(error) => return Ok(send(json!({"ok":false,"code":error.code()}))?),
    };
    let mut result = change_avatar(&start.account, &start.password, &image.bytes, "Android");
    drop(start);
    drop(bytes);
    loop {
        send(json!({"ok":result.ok, "code":result.code, "step":result.step, "captcha_image":result.captcha_image}))?;
        let Some(handle) = result.handle else { break };
        let Some(line) = lines.next() else { break };
        let answer: String = serde_json::from_str(&line?)?;
        result = continue_captcha(handle, &answer);
    }
    Ok(())
}

fn main() {
    if run().is_err() {
        let _ = send(json!({"ok":false,"code":"internal_error"}));
    }
}
