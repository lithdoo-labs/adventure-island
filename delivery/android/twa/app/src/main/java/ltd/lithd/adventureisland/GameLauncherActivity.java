package ltd.lithd.adventureisland;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;

import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.SessionStore;
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore;
import com.google.androidbrowserhelper.trusted.TwaLauncher;
import com.google.androidbrowserhelper.trusted.splashscreens.SplashScreenStrategy;

/** Bounds browser handoff only. Page startup and installation have their own lifecycle. */
public final class GameLauncherActivity extends LauncherActivity {
    private static final long CONNECT_TIMEOUT_MS = 5_000;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::onTimeout;
    private TwaLauncher connecting;
    private AlertDialog recovery;
    private boolean launchOnResume;

    @Override
    protected boolean shouldLaunchImmediately() {
        // ABH calls this only after checking task reuse and restored launch state.
        launchOnResume = true;
        return false;
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (launchOnResume && !isFinishing()) {
            launchOnResume = false;
            launchTwa();
        }
    }

    @Override
    protected TwaLauncher createTwaLauncher() {
        // Match ABH's provider selection and per-task session. Its completion callback
        // runs at browser handoff, before any game content is downloaded.
        return new TwaLauncher(this, null, SessionStore.makeSessionId(getTaskId()),
                new SharedPreferencesTokenStore(this)) {
            @Override
            public void launch(TrustedWebActivityIntentBuilder builder, CustomTabsCallback callback,
                    SplashScreenStrategy splash, Runnable completed, FallbackStrategy fallback) {
                connecting = this;
                handler.postDelayed(timeout, CONNECT_TIMEOUT_MS);
                super.launch(builder, callback, splash, () -> {
                    if (connecting != this) return;
                    handler.removeCallbacks(timeout);
                    connecting = null;
                    completed.run();
                }, (context, request, provider, done) -> {
                    if (connecting == this) fallback.launch(context, request, provider, done);
                });
            }
        };
    }

    private void cancelConnection() {
        handler.removeCallbacks(timeout);
        if (connecting != null) {
            TwaLauncher pending = connecting;
            connecting = null;
            pending.destroy();
        }
    }

    private void onTimeout() {
        if (connecting == null) return;
        String provider = connecting.getProviderPackage();
        cancelConnection();
        if (!isFinishing()) showRecovery(provider);
    }

    private void showRecovery(String provider) {
        PackageManager packages = getPackageManager();
        Intent open = provider == null ? null : packages.getLaunchIntentForPackage(provider);
        AlertDialog.Builder dialog = new AlertDialog.Builder(this)
                .setTitle(R.string.browser_timeout)
                .setMessage(R.string.browser_missing)
                .setNegativeButton(R.string.exit_game, (d, which) -> finish())
                .setPositiveButton(R.string.retry, (d, which) -> launchTwa())
                .setOnCancelListener(d -> finish());
        if (open != null) {
            try {
                CharSequence name = packages.getApplicationLabel(packages.getApplicationInfo(provider, 0));
                dialog.setMessage(getString(R.string.browser_help, name))
                        .setNeutralButton(R.string.open_browser, (d, which) -> {
                            try {
                                startActivity(open);
                                launchOnResume = true;
                            } catch (ActivityNotFoundException | SecurityException unavailable) {
                                showRecovery(null);
                            }
                        });
            } catch (PackageManager.NameNotFoundException unavailable) {
                // The provider was removed. Keep retry and exit available.
            }
        }
        recovery = dialog.show();
    }

    @Override
    protected void onPause() {
        if (connecting != null) {
            cancelConnection();
            launchOnResume = true;
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        cancelConnection();
        if (recovery != null) recovery.dismiss();
        super.onDestroy();
    }
}
