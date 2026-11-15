#[cfg(windows)]
mod imp {
    use std::{
        collections::HashSet,
        sync::{
            atomic::{AtomicBool, Ordering},
            Condvar, Mutex, OnceLock,
        },
        time::Duration,
    };

    use windows::{
        core::{Interface, GUID},
        Win32::{
            Foundation::{CloseHandle, RPC_E_CHANGED_MODE},
            Media::Audio::{
                eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
                ISimpleAudioVolume, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
            },
            System::{
                Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED},
                Diagnostics::ToolHelp::{
                    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                    TH32CS_SNAPPROCESS,
                },
            },
        },
    };

    static SHOULD_BE_AUDIBLE: AtomicBool = AtomicBool::new(false);
    static WAKE_SIGNAL: OnceLock<(Mutex<u64>, Condvar)> = OnceLock::new();
    static STARTED: OnceLock<()> = OnceLock::new();

    fn is_headless_muted() -> bool {
        std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS")
            .map(|v| v.contains("--mute-audio"))
            .unwrap_or(false)
    }

    fn collect_descendant_pids(root_pid: u32) -> HashSet<u32> {
        let mut owned = HashSet::new();
        owned.insert(root_pid);

        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
                return owned;
            };
            let mut edges: Vec<(u32, u32)> = Vec::new();
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            if Process32FirstW(snap, &mut entry).is_ok() {
                loop {
                    edges.push((entry.th32ProcessID, entry.th32ParentProcessID));
                    if Process32NextW(snap, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);

            loop {
                let before = owned.len();
                for &(pid, ppid) in &edges {
                    if owned.contains(&ppid) {
                        owned.insert(pid);
                    }
                }
                if owned.len() == before {
                    break;
                }
            }
        }
        owned
    }

    /// Ensures no CoreAudio session owned by this app's WebView2 child tree is stuck
    /// at zero volume or muted in Windows Volume Mixer / PolicyConfig.
    pub fn ensure_own_webview_unmuted() {
        if is_headless_muted() {
            return;
        }
        let pids = collect_descendant_pids(std::process::id());
        unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let did_init = hr.is_ok();
            if hr.is_err() && hr != RPC_E_CHANGED_MODE {
                return;
            }

            let _ = (|| -> windows::core::Result<()> {
                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
                let endpoints = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
                let dev_count = endpoints.GetCount()?;
                let zero_guid = GUID::zeroed();

                for d in 0..dev_count {
                    let Ok(dev) = endpoints.Item(d) else {
                        continue;
                    };
                    let Ok(mgr) = dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else {
                        continue;
                    };
                    let Ok(ses_enum) = mgr.GetSessionEnumerator() else {
                        continue;
                    };
                    let Ok(ses_count) = ses_enum.GetCount() else {
                        continue;
                    };

                    for s in 0..ses_count {
                        let Ok(ctl) = ses_enum.GetSession(s) else {
                            continue;
                        };
                        let Ok(ctl2) = ctl.cast::<IAudioSessionControl2>() else {
                            continue;
                        };
                        let Ok(pid) = ctl2.GetProcessId() else {
                            continue;
                        };
                        if pid == 0 || !pids.contains(&pid) {
                            continue;
                        }
                        let Ok(simple) = ctl.cast::<ISimpleAudioVolume>() else {
                            continue;
                        };
                        let vol = simple.GetMasterVolume().unwrap_or(1.0);
                        let muted = simple.GetMute().map(|b| b.as_bool()).unwrap_or(false);
                        if muted || vol < 0.05 {
                            let _ = simple.SetMasterVolume(1.0, &zero_guid);
                            let _ = simple.SetMute(false, &zero_guid);
                        }
                    }
                }
                Ok(())
            })();

            if did_init {
                CoUninitialize();
            }
        }
    }

    pub fn start_guard() {
        if is_headless_muted() {
            return;
        }
        STARTED.get_or_init(|| {
            let sig = WAKE_SIGNAL.get_or_init(|| (Mutex::new(0), Condvar::new()));
            std::thread::Builder::new()
                .name("ytm-audio-guard".into())
                .spawn(move || {
                    for delay in [1500u64, 3500u64] {
                        std::thread::sleep(Duration::from_millis(delay));
                        ensure_own_webview_unmuted();
                    }

                    let (lock, cvar) = sig;
                    let mut seen_seq = *lock.lock().unwrap();
                    loop {
                        let mut guard = lock.lock().unwrap();
                        if *guard == seen_seq {
                            if SHOULD_BE_AUDIBLE.load(Ordering::Relaxed) {
                                let (g, _) =
                                    cvar.wait_timeout(guard, Duration::from_millis(2000)).unwrap();
                                guard = g;
                            } else {
                                guard = cvar.wait(guard).unwrap();
                            }
                        }
                        seen_seq = *guard;
                        drop(guard);

                        if SHOULD_BE_AUDIBLE.load(Ordering::Relaxed) {
                            ensure_own_webview_unmuted();
                        }
                    }
                })
                .ok();
        });
    }

    pub fn wake_guard() {
        SHOULD_BE_AUDIBLE.store(true, Ordering::Relaxed);
        if let Some((lock, cvar)) = WAKE_SIGNAL.get() {
            if let Ok(mut seq) = lock.lock() {
                *seq = seq.wrapping_add(1);
                cvar.notify_all();
            }
        }
    }

    pub fn notify_playback_state(should_be_audible: bool) {
        let prev = SHOULD_BE_AUDIBLE.swap(should_be_audible, Ordering::Relaxed);
        if should_be_audible && !prev {
            wake_guard();
        }
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn start_guard() {}
    pub fn wake_guard() {}
    pub fn notify_playback_state(_should_be_audible: bool) {}
}

pub use imp::{notify_playback_state, start_guard, wake_guard};
