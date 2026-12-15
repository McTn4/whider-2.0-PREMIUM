package com.whider.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;

import androidx.annotation.NonNull;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;

/**
 * Entrar con Microsoft o Apple: la página /entrar/ de la web se abre en una pestaña del navegador DENTRO de la app
 * (pestañas personalizadas), no en el navegador aparte. Comparte las sesiones del navegador (si ya entraste en
 * Microsoft, no hay que volver a escribir nada) y, al volver a WHIDER (whider://auth…), la pestaña se cierra sola: la
 * actividad es singleTask y queda encima. Sin un navegador con pestañas personalizadas, se abre el navegador como antes.
 * prepare() lo calienta mientras se ve la pantalla de acceso, para que la pestaña se abra al momento.
 */
final class AuthTab {
    private static final int TOOLBAR = Color.parseColor("#121316");
    private CustomTabsServiceConnection connection;
    private CustomTabsSession session;
    private Uri warmUrl;

    /** Conecta con el navegador (una vez) y le adelanta la dirección que se va a abrir */
    void prepare(Activity activity, Uri uri) {
        warmUrl = uri;
        if (session != null) {
            session.mayLaunchUrl(uri, null, null);
            return;
        }
        if (connection != null) return;
        String pkg = CustomTabsClient.getPackageName(activity, null);
        if (pkg == null) return;
        connection = new CustomTabsServiceConnection() {
            @Override
            public void onCustomTabsServiceConnected(@NonNull ComponentName name, @NonNull CustomTabsClient client) {
                try {
                    client.warmup(0L);
                    session = client.newSession(null);
                    if (session != null && warmUrl != null) session.mayLaunchUrl(warmUrl, null, null);
                } catch (RuntimeException ignored) {
                    // Solo es para ir más rápido
                }
            }

            @Override
            public void onServiceDisconnected(ComponentName name) {
                session = null;
                connection = null;
            }
        };
        try {
            if (!CustomTabsClient.bindCustomTabsService(activity, pkg, connection)) connection = null;
        } catch (RuntimeException e) {
            connection = null;
        }
    }

    /** Abre la dirección en la pestaña (o en el navegador, si no hay pestañas personalizadas) */
    void open(Activity activity, Uri uri) {
        CustomTabsIntent.Builder builder = session != null ? new CustomTabsIntent.Builder(session) : new CustomTabsIntent.Builder();
        CustomTabColorSchemeParams colors = new CustomTabColorSchemeParams.Builder()
                .setToolbarColor(TOOLBAR)
                .setNavigationBarColor(TOOLBAR)
                .build();
        CustomTabsIntent tab = builder
                .setShowTitle(true)
                .setUrlBarHidingEnabled(false)
                .setShareState(CustomTabsIntent.SHARE_STATE_OFF)
                .setColorScheme(CustomTabsIntent.COLOR_SCHEME_DARK)
                .setDefaultColorSchemeParams(colors)
                .build();
        try {
            tab.launchUrl(activity, uri);
        } catch (ActivityNotFoundException | SecurityException e) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
                // Sin navegador
            }
        }
    }

    /** Al cerrar la actividad */
    void release(Activity activity) {
        if (connection != null) {
            try {
                activity.unbindService(connection);
            } catch (RuntimeException ignored) {
                // Ya desconectado
            }
        }
        connection = null;
        session = null;
    }
}
