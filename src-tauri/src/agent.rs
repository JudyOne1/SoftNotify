//! MCP over stdio. The desktop process owns all reads and writes to the live store.
use crate::config::{Store, MAX_REMINDERS, MAX_SCHEDULES};
use crate::state::AppState;
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const ENABLED: &str = "agent-enabled";
const CALL: &str = "--softnotify-agent-call";
const DISABLED: &str = "请先在 SoftNotify 的「应用与数据」中启用 Agent 配置";

// 本机授权独立于可导入、导出的提醒配置。
#[tauri::command]
pub fn agent_settings(app: AppHandle, enabled: Option<bool>) -> Result<Value, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let flag = dir.join(ENABLED);
    if let Some(enable) = enabled {
        if enable {
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            std::fs::write(&flag, b"").map_err(|e| e.to_string())?;
        } else if flag.is_file() {
            std::fs::remove_file(&flag).map_err(|e| e.to_string())?;
        }
    }
    let command = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(
        json!({"enabled":flag.is_file(), "config":{"mcpServers":{"softnotify":{
            "command":command, "args":["--mcp",dir]
        }}}}),
    )
}

fn tools() -> Value {
    json!({"tools":[
        {"name":"list_reminders", "description":"查看本机间隔提醒、定时日程、暂停和当前模式。",
         "inputSchema":{"type":"object","properties":{},"additionalProperties":false}},
        {"name":"save_reminder", "description":"按稳定 key 创建或更新 Agent 提醒。传 intervalMinutes 或本机时间 time 二选一。修改时提供完整参数，使用 enabled=false 可停用。",
         "inputSchema":{"type":"object","required":["key","name"],"additionalProperties":false,
         "properties":{
            "key":{"type":"string","pattern":"^[a-zA-Z0-9_-]{1,48}$","description":"同一提醒始终使用相同 key"},
            "name":{"type":"string","minLength":1,"maxLength":20},
            "message":{"type":"string","minLength":1,"maxLength":100},
            "intervalMinutes":{"type":"integer","minimum":1,"maximum":10080},
            "time":{"type":"string","pattern":"^([01][0-9]|2[0-3]):[0-5][0-9]$"},
            "weekdays":{"type":"array","items":{"type":"integer","minimum":0,"maximum":6},"maxItems":7,"description":"仅定时日程，0 周日，1 周一，省略或空数组为每天"},
            "dailyGoal":{"type":"integer","minimum":1,"maximum":99},
            "enabled":{"type":"boolean","default":true}
         }}}
    ]})
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Reminder {
    key: String,
    name: String,
    message: Option<String>,
    interval_minutes: Option<u32>,
    time: Option<String>,
    weekdays: Option<Vec<u32>>,
    daily_goal: Option<u32>,
    enabled: Option<bool>,
}

fn apply(store: &mut Store, name: &str, args: Value) -> Result<Value, String> {
    let cfg = &store.config;
    if name == "list_reminders" && args == json!({}) {
        return Ok(json!({"reminders":cfg.reminders,"schedules":cfg.schedules,
            "paused":cfg.paused,"pausedUntil":cfg.paused_until,"activeProfile":cfg.profile_in_effect(chrono::Local::now()),
            "quietEnabled":cfg.quiet_enabled,"quietStart":cfg.quiet_start,"quietEnd":cfg.quiet_end}));
    }
    if name != "save_reminder" {
        return Err("工具名或参数错误".into());
    }
    let input: Reminder = serde_json::from_value(args).map_err(|e| e.to_string())?;
    let name = input.name.trim();
    let message = input.message.as_deref().unwrap_or(name).trim();
    if !(1..=48).contains(&input.key.len())
        || !input
            .key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        || !(1..=20).contains(&name.chars().count())
        || !(1..=100).contains(&message.chars().count())
        || input.daily_goal.is_some_and(|n| !(1..=99).contains(&n))
    {
        return Err("请检查 key、名称、提醒文案及每日目标".into());
    }
    let id = format!("agent-{}", input.key);
    let mut item = json!({"id":id,"name":name,"texts":[message],"dailyGoal":input.daily_goal,
        "enabled":input.enabled.unwrap_or(true)});
    let (field, mut items, limit) = match (input.interval_minutes, input.time) {
        (Some(n @ 1..=10080), None) if input.weekdays.is_none() => {
            item["intervalSeconds"] = json!(n * 60);
            ("reminders", json!(cfg.reminders), MAX_REMINDERS)
        }
        (None, Some(time)) => {
            let days = input.weekdays.unwrap_or_default();
            if time.len() != 5
                || chrono::NaiveTime::parse_from_str(&time, "%H:%M").is_err()
                || days.len() > 7
                || days.iter().any(|day| *day > 6)
            {
                return Err("请使用 24 小时制 HH:MM 和 0 到 6 的星期编号".into());
            }
            item["time"] = json!(time);
            item["weekdays"] = json!(days);
            ("schedules", json!(cfg.schedules), MAX_SCHEDULES)
        }
        _ => return Err("请选择间隔分钟数或固定时刻，星期仅适用于固定时刻".into()),
    };
    let list = items.as_array_mut().unwrap();
    let existing = list.iter_mut().find(|row| row["id"] == id);
    let created = existing.is_none();
    if let Some(row) = existing {
        // 保留用户在桌面端单独选择的音色、静默和强提醒偏好。
        row.as_object_mut()
            .unwrap()
            .extend(item.as_object().unwrap().clone());
    } else {
        if cfg.find_item(&id).is_some() {
            return Err("该 key 已用于其他类型，请更换 key".into());
        }
        if list.len() >= limit {
            return Err("已达提醒数量上限".into());
        }
        list.push(item);
    }
    store.apply_patch(json!({(field):items}))?;
    Ok(json!({"id":id,"created":created,"enabled":input.enabled.unwrap_or(true)}))
}

// 只传随机请求目录名，避免提醒正文出现在命令行；目录位于应用数据目录，随请求回收。
fn forward(dir: &Path, params: &Value) -> Result<Value, String> {
    if !dir.join(ENABLED).is_file() {
        return Err(DISABLED.into());
    }
    let request = tempfile::Builder::new()
        .prefix("mcp-")
        .rand_bytes(24)
        .tempdir_in(dir)
        .map_err(|e| e.to_string())?;
    let path = request.path();
    std::fs::write(path.join("request.json"), params.to_string()).map_err(|e| e.to_string())?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut child = std::process::Command::new(exe)
        .arg(CALL)
        .arg(path.file_name().unwrap())
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(10) {
        if let Ok(bytes) = std::fs::read(path.join("result.json")) {
            return serde_json::from_slice::<Result<Value, String>>(&bytes)
                .map_err(|e| e.to_string())?;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    Err("桌面端未及时响应，请检查应用并用相同 key 重试".into())
}

pub fn handle_call(app: &AppHandle, args: &[String]) -> bool {
    if args.get(1).map(String::as_str) != Some(CALL) {
        return false;
    }
    let Some(folder) = args.get(2) else {
        return true;
    };
    let Some(suffix) = folder.strip_prefix("mcp-") else {
        return true;
    };
    if suffix.len() != 24 || !suffix.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return true;
    }
    let Ok(dir) = app.path().app_data_dir() else {
        return true;
    };
    let path = dir.join(folder);
    let Ok(bytes) = std::fs::read(path.join("request.json")) else {
        return true;
    };
    let Ok(params) = serde_json::from_slice::<Value>(&bytes) else {
        return true;
    };
    let name = params["name"].as_str().unwrap_or("");
    let result = if !dir.join(ENABLED).is_file() {
        Err(DISABLED.to_string())
    } else if let Some(state) = app.try_state::<AppState>() {
        let args = params
            .get("arguments")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let outcome = apply(&mut state.store.lock().unwrap(), name, args);
        if outcome.is_ok() && name == "save_reminder" {
            crate::apply_config_change(app);
        }
        outcome
    } else {
        Err("应用正在启动，请重试".into())
    };
    if let Ok(mut file) = tempfile::NamedTempFile::new_in(&path) {
        if serde_json::to_writer(&mut file, &result).is_ok() {
            let _ = file.persist(path.join("result.json"));
        }
    }
    true
}

fn rpc(request: Value, dir: &Path) -> Option<Value> {
    let id = request.get("id").cloned().unwrap_or(Value::Null);
    let error = |code, message: &str| json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":message}});
    if request["jsonrpc"] != "2.0" || !request["method"].is_string() {
        return Some(error(-32600, "Invalid request"));
    }
    request.get("id")?;
    let params = &request["params"];
    let result = match request["method"].as_str()? {
        "initialize" => {
            let protocol = match params["protocolVersion"].as_str() {
                Some(v @ ("2024-11-05" | "2025-03-26" | "2025-06-18")) => v,
                _ => "2025-11-25",
            };
            json!({"protocolVersion":protocol,"capabilities":{"tools":{}},
                "serverInfo":{"name":"softnotify","version":env!("CARGO_PKG_VERSION")}})
        }
        "ping" => json!({}),
        "tools/list" => tools(),
        "tools/call" => {
            if !matches!(
                params["name"].as_str(),
                Some("list_reminders" | "save_reminder")
            ) {
                return Some(error(-32602, "Unknown tool"));
            }
            match forward(dir, params) {
                Ok(value) => json!({"content":[{"type":"text","text":value.to_string()}]}),
                Err(msg) => json!({"isError":true,"content":[{"type":"text","text":msg}]}),
            }
        }
        _ => return Some(error(-32601, "Method not found")),
    };
    Some(json!({"jsonrpc":"2.0","id":id,"result":result}))
}

pub fn serve(dir: PathBuf) {
    let mut output = io::stdout().lock();
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let response = match serde_json::from_str(&line) {
            Ok(request) => rpc(request, &dir),
            Err(_) => Some(
                json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}),
            ),
        };
        if let Some(response) = response {
            if writeln!(output, "{response}")
                .and_then(|_| output.flush())
                .is_err()
            {
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upsert_is_idempotent_and_preserves_existing_reminders() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::load(dir.path());
        let args = json!({"key":"move","name":"活动","intervalMinutes":45});
        let first = apply(&mut store, "save_reminder", args.clone()).unwrap();
        assert_eq!(first["created"], true);
        store.config.reminders[1].strict = true;
        let retry = apply(&mut store, "save_reminder", args).unwrap();
        assert_eq!(retry["created"], false);
        let saved = Store::load(dir.path());
        assert_eq!(saved.config.reminders.len(), 2);
        assert_eq!(saved.config.reminders[0].id, "water");
        assert!(saved.config.reminders[1].strict);
        assert_eq!(saved.config.reminders[1].interval_seconds, 2700);
    }

    #[test]
    fn schedule_validation_precedes_mutation() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::load(dir.path());
        let valid = json!({"key":"home","name":"下班","time":"18:30","weekdays":[1,2,3,4,5]});
        apply(&mut store, "save_reminder", valid).unwrap();
        let before = json!(store.config);
        for bad in [
            json!({"key":"home","name":"覆盖","intervalMinutes":20}),
            json!({"key":"x","name":"测试","time":"24:60"}),
            json!({"key":"x","name":"测试","time":"12:00","weekdays":[7]}),
            json!({"key":"x","name":"测试","time":"12:00","intervalMinutes":1}),
            json!({"key":"x","name":"测试","intervalMinutes":0}),
            json!({"key":"x","name":"测试","intervalMinutes":10,"autostart":true}),
        ] {
            assert!(apply(&mut store, "save_reminder", bad).is_err());
            assert_eq!(json!(store.config), before);
        }
        assert_eq!(json!(Store::load(dir.path()).config), before);
    }

    #[test]
    fn mcp_handshake_and_disabled_access() {
        let dir = tempfile::tempdir().unwrap();
        let request = |method: &str, params: Value| {
            rpc(
                json!({"jsonrpc":"2.0","id":1,"method":method,"params":params}),
                dir.path(),
            )
            .unwrap()
        };
        assert_eq!(
            request("initialize", json!({"protocolVersion":"2025-06-18"}))["result"]
                ["protocolVersion"],
            "2025-06-18"
        );
        assert_eq!(
            request("tools/list", json!({}))["result"]["tools"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert_eq!(
            request("tools/call", json!({"name":"list_reminders"}))["result"]["isError"],
            true
        );
    }
}
