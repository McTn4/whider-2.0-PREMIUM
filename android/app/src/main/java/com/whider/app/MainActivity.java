package com.whider.app;

import android.Manifest;
import android.app.AlarmManager;
import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.webkit.WebViewAssetLoader;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends AppCompatActivity {

    static final String EXTRA_OPEN_SCREEN = "open_screen";
    /** Abrir una tarea concreta (al tocar su nombre en el widget «Hoy») */
    static final String EXTRA_OPEN_TASK = "open_task";
    static volatile boolean isForeground = false;
    /** La app abierta (aunque esté detrás): el widget le avisa al marcar una tarea */
    private static WeakReference<MainActivity> live = new WeakReference<>(null);

    /*
     * La app se sirve desde un origen HTTPS local (WebViewAssetLoader). Así funcionan
     * IndexedDB, las cuentas (Firebase) y la copia sin conexión de forma fiable.
     * Las versiones anteriores usaban file://; al actualizar desde una de ellas se migran sus datos
     * (en una instalación nueva no hay nada que migrar y el acceso a archivos queda cerrado).
     */
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String APP_URL = "https://" + ASSET_HOST + "/assets/www/index.html";
    private static final String LEGACY_URL = "file:///android_asset/www/index.html";
    /** La web de WHIDER y su dirección de antes: sus enlaces de invitación se abren aquí (los mismos que en el manifiesto) */
    private static final List<String> WEB = Arrays.asList("whider.com", "whider-red.vercel.app");
    static final String PREFS = "whider_native";
    private static final String STORE = "whider_store";
    private static final String PREF_MIGRATED = "migrated_file_origin";
    private static final String PREF_ASKED_NOTIF = "asked_notifications";
    /** Fondo de la app (el mismo que --bg en css/tokens.css): se ve detrás de las barras del sistema */
    private static final int APP_BG = 0xFF121316;
    /** El mismo fondo con el tema claro (--bg del tema claro) */
    private static final int APP_BG_LIGHT = 0xFFF6F7F9;
    /** Último tema que pidió la web: al abrir, las barras y el fondo ya salen a juego (y el widget) */
    static final String PREF_LIGHT = "light_theme";
    private FrameLayout rootView;
    private static final int REQ_NOTIFICATIONS = 4021;
    private static final int REQ_CAMERA = 4022;
    /** Petición de cámara de la web (escáner de QR) esperando el permiso de Android */
    private PermissionRequest pendingCamera;
    /** Enlace de invitación que llegó al abrir la app (se entrega cuando la web está lista) */
    private String pendingLink;
    /** Texto compartido desde otra app, pendiente de entregar a la web */
    private JSONObject pendingShare;
    /** Lo último que se pidió abrir (pantalla o tarea, desde el widget, un acceso directo o un aviso): gana lo más reciente */
    private int openSeq = 0;
    /** Cuándo se cerró por última vez el proceso que pinta la web (para no reiniciar la pantalla en bucle) */
    private static long rendererGoneAt = 0;

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private CredentialManager credentialManager;
    /** Microsoft y Apple: la página de acceso, en una pestaña del navegador dentro de la app */
    private final AuthTab authTab = new AuthTab();
    private ValueCallback<Uri[]> pendingFileCallback;
    private ActivityResultLauncher<PickVisualMediaRequest> photoPicker;
    private ActivityResultLauncher<PickVisualMediaRequest> photosPicker;
    private ActivityResultLauncher<Intent> filePicker;
    /** Guardar un adjunto donde elija el usuario (Android 9 o anterior, sin Descargas compartidas) */
    private ActivityResultLauncher<String> saveDocument;
    private byte[] pendingSave;
    private String pendingSaveMime = "application/octet-stream";
    /** Escribir archivos fuera del hilo de la interfaz y del de JavaScript */
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        live = new WeakReference<>(this);
        Notifier.ensureChannel(this);

        // Selector de fotos del sistema (sin permisos) para la foto de perfil
        photoPicker = registerForActivityResult(new ActivityResultContracts.PickVisualMedia(), uri -> {
            if (pendingFileCallback == null) return;
            pendingFileCallback.onReceiveValue(uri != null ? new Uri[]{uri} : null);
            pendingFileCallback = null;
        });
        // Varias fotos a la vez para adjuntarlas en el Cuaderno
        photosPicker = registerForActivityResult(new ActivityResultContracts.PickMultipleVisualMedia(20), uris -> {
            if (pendingFileCallback == null) return;
            pendingFileCallback.onReceiveValue(uris != null && !uris.isEmpty() ? uris.toArray(new Uri[0]) : null);
            pendingFileCallback = null;
        });
        filePicker = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (pendingFileCallback == null) return;
            // Con varios archivos elegidos llegan en ClipData (parseResult solo lee el primero)
            Uri[] picked = null;
            Intent data = result.getData();
            if (result.getResultCode() == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    picked = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) picked[i] = clip.getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    picked = new Uri[]{data.getData()};
                }
            }
            pendingFileCallback.onReceiveValue(picked);
            pendingFileCallback = null;
        });
        saveDocument = registerForActivityResult(new ActivityResultContracts.CreateDocument("application/octet-stream") {
            @NonNull
            @Override
            public Intent createIntent(@NonNull Context context, @NonNull String input) {
                Intent i = super.createIntent(context, input);
                i.setType(pendingSaveMime);
                return i;
            }
        }, uri -> {
            final byte[] data = pendingSave;
            pendingSave = null;
            if (uri == null) { fileSaved(false); return; }
            io.execute(() -> {
                boolean done = false;
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    // Sin datos: Android cerró la app mientras se elegía el sitio
                    if (out == null || data == null) throw new IllegalStateException("sin destino o sin datos");
                    out.write(data);
                    done = true;
                } catch (Exception e) {
                    done = false;
                }
                final boolean ok = done;
                runOnUiThread(() -> { toast(Lang.str(MainActivity.this, ok ? R.string.file_saved : R.string.file_save_failed)); fileSaved(ok); });
            });
        });

        // De borde a borde (obligatorio desde Android 15): la app dibuja detrás de las barras del sistema
        // y aparta el contenido con sus márgenes; el teclado encoge la vista como antes adjustResize.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        boolean light = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(PREF_LIGHT, false);
        bars.setAppearanceLightStatusBars(light);
        bars.setAppearanceLightNavigationBars(light);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) getWindow().setNavigationBarContrastEnforced(false);

        webView = new WebView(this);
        webView.setBackgroundColor(light ? APP_BG_LIGHT : APP_BG);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        FrameLayout root = new FrameLayout(this);
        rootView = root;
        root.setBackgroundColor(light ? APP_BG_LIGHT : APP_BG);
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets sys = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(sys.left, sys.top, sys.right, Math.max(sys.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(root);

        // Instalación nueva: no hay datos de versiones con file:// que migrar
        SharedPreferences nativePrefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean migrated = nativePrefs.getBoolean(PREF_MIGRATED, false);
        if (!migrated && isFreshInstall()) {
            nativePrefs.edit().putBoolean(PREF_MIGRATED, true).apply();
            migrated = true;
        }

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        // Solo hace falta leer file:// para migrar los datos de una versión muy antigua
        settings.setAllowFileAccess(!migrated);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // La app tiene su propio ajuste de tamaño de texto (Ajustes → Apariencia): la primera vez lo elige
        // según el tamaño de letra del sistema (fontScale), sin escalar a ciegas y descuadrar el diseño.
        settings.setTextZoom(100);

        assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(ASSET_HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        credentialManager = CredentialManager.create(this);

        webView.addJavascriptInterface(new WhiderBridge(), "WhiderAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openExternally(request.getUrl());
            }

            /**
             * Android ha cerrado el proceso que pinta la web (falta de memoria) o ha fallado. Sin esto se cerraba WHIDER
             * entero: se vuelve a crear la pantalla, ahora mismo si está a la vista o al volver a ella (onResume).
             */
            @Override
            @TargetApi(Build.VERSION_CODES.O)
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == webView) {
                    webView = null;
                    if (rootView != null) rootView.removeView(view);
                }
                view.destroy();
                if (isForeground) restartScreen();
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            /** Cámara para el escáner de códigos QR (solo para la propia app) */
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean video = false;
                    for (String r : request.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) video = true;
                    Uri origin = request.getOrigin();
                    if (!video || origin == null || !ASSET_HOST.equals(origin.getHost())) { request.deny(); return; }
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        if (pendingCamera != null) pendingCamera.deny();
                        pendingCamera = request;
                        ActivityCompat.requestPermissions(MainActivity.this, new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
                pendingFileCallback = callback;
                boolean images = false;
                for (String type : params.getAcceptTypes()) {
                    if (type != null && type.startsWith("image")) images = true;
                }
                boolean multiple = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                try {
                    if (images) {
                        PickVisualMediaRequest req = new PickVisualMediaRequest.Builder()
                                .setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE)
                                .build();
                        if (multiple) photosPicker.launch(req); else photoPicker.launch(req);
                    } else {
                        filePicker.launch(pickIntent(params.getAcceptTypes(), multiple));
                    }
                    return true;
                } catch (Exception e) {
                    pendingFileCallback = null;
                    toast(Lang.str(MainActivity.this, R.string.no_picker));
                    return false;
                }
            }
        });

        // Atrás: la web cierra hojas/presentación o vuelve a la pantalla inicial; si no, se sale
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) { finish(); return; }
                webView.evaluateJavascript(
                        "(function(){try{return !!(window.Whider&&Whider.App&&Whider.App.handleBack());}catch(e){return false;}})()",
                        value -> { if (!"true".equals(value)) finish(); });
            }
        });

        if (!migrated) webView.loadUrl(LEGACY_URL);          // Copia los datos de la versión anterior y vuelve
        // Al volver a crearse, sigue donde estaba; si no quedó nada guardado, se carga desde el principio (y no en blanco)
        else if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) webView.loadUrl(APP_URL);
        handleLaunchIntent(getIntent());
    }

    /**
     * Elegir archivos con la app de archivos del sistema. Los tipos de «accept» pueden ser extensiones (.csv, .json,
     * .ics, .md), que Android no entiende: con ellas se dejan ver todos los archivos y la web comprueba el que se elige.
     */
    static Intent pickIntent(String[] accept, boolean multiple) {
        List<String> types = new ArrayList<>();
        boolean byExtension = false;
        if (accept != null) for (String group : accept) {
            if (group == null) continue;
            for (String one : group.split(",")) {
                String t = one.trim().toLowerCase(Locale.ROOT);
                if (t.isEmpty()) continue;
                if (t.matches("[a-z0-9.+*-]+/[a-z0-9.+*-]+")) types.add(t); else byExtension = true;
            }
        }
        Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
        pick.addCategory(Intent.CATEGORY_OPENABLE);
        pick.setType("*/*");
        if (!byExtension && !types.isEmpty()) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
        if (multiple) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        return pick;
    }

    /** Vuelve a crear la pantalla cuando se ha cerrado el proceso de la web; si pasa dos veces seguidas, se cierra la app */
    private void restartScreen() {
        long now = System.currentTimeMillis();
        boolean again = now - rendererGoneAt < 10000;
        rendererGoneAt = now;
        if (again) finish(); else recreate();
    }

    /** Primera instalación (no una actualización): en ella no puede haber datos de versiones anteriores */
    @SuppressWarnings("deprecation")
    private boolean isFreshInstall() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            return pi.firstInstallTime == pi.lastUpdateTime;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        isForeground = true;
        // Android cerró el proceso de la web mientras la app estaba detrás
        if (webView == null) { restartScreen(); return; }
        webView.onResume();
        // Lo marcado en el widget mientras la app estaba cerrada o detrás
        if (TodayWidget.hasActions(this)) applyWidgetActions();
    }

    /** El widget acaba de marcar una tarea: si la app está abierta (aunque sea detrás), la web lo aplica ya */
    static void widgetActionsWaiting() {
        MainActivity a = live.get();
        if (a != null) a.applyWidgetActions();
    }

    private void applyWidgetActions() {
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript("window.Whider&&Whider.App&&Whider.App.widgetActions&&Whider.App.widgetActions();", null);
        });
    }

    @Override
    protected void onPause() {
        isForeground = false;
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleLaunchIntent(intent);
    }

    /** Abrir una pantalla concreta al pulsar una notificación, o una invitación (whider:// o enlace web) */
    private void handleLaunchIntent(Intent intent) {
        if (intent == null || webView == null) return;
        Uri data = intent.getData();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && data != null) {
            String scheme = data.getScheme(), host = data.getHost(), path = data.getPath();
            boolean ours = "whider".equals(scheme) || ("https".equals(scheme) && WEB.contains(host) && path != null && path.startsWith("/i"));
            if (ours) { pendingLink = data.toString(); intent.setData(null); deliverPendingLink(0); }
        }
        // «Compartir con WHIDER» desde otra app: el texto (y el asunto) pasan a una tarea nueva
        if (Intent.ACTION_SEND.equals(intent.getAction()) && intent.getType() != null && intent.getType().startsWith("text/")) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT), subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (text != null || subject != null) {
                try {
                    pendingShare = new JSONObject().put("text", text == null ? "" : text).put("title", subject == null ? "" : subject);
                } catch (Exception ignored) {
                    pendingShare = null;
                }
                intent.setAction(Intent.ACTION_MAIN);
                intent.removeExtra(Intent.EXTRA_TEXT);
                intent.removeExtra(Intent.EXTRA_SUBJECT);
                deliverPendingShare(0);
            }
        }
        // Desde el widget, un acceso directo o un aviso: «newtoday» (el + del widget) y «newtask» crean una tarea; lo demás, esa pantalla
        String screen = intent.getStringExtra(EXTRA_OPEN_SCREEN);
        if (screen != null) {
            intent.removeExtra(EXTRA_OPEN_SCREEN);
            if (screen.matches("[a-z]{1,24}")) deliverOpen("Whider.App.openScreen(" + JSONObject.quote(screen) + ")", ++openSeq, 0);
        }
        // Una tarea concreta (su nombre en el widget)
        String task = intent.getStringExtra(EXTRA_OPEN_TASK);
        if (task != null) {
            intent.removeExtra(EXTRA_OPEN_TASK);
            if (!task.isEmpty() && task.length() <= 200) deliverOpen("Whider.App.openTask(" + JSONObject.quote(task) + ")", ++openSeq, 0);
        }
    }

    /** Entrega a la web lo que hay que abrir; si aún está cargando (o pidiendo la cuenta), lo vuelve a intentar */
    private void deliverOpen(final String call, final int seq, final int attempt) {
        if (webView == null || attempt > 25 || seq != openSeq) return;
        webView.postDelayed(() -> {
            if (webView == null || seq != openSeq) return;
            webView.evaluateJavascript("(function(){try{return !!(window.Whider&&Whider.App&&Whider.App.openTask&&" + call + ");}catch(e){return false;}})()",
                    value -> { if (!"true".equals(value)) deliverOpen(call, seq, attempt + 1); });
        }, attempt == 0 ? 350 : 600);
    }

    /** Entrega lo compartido a la web; si aún está cargando, lo vuelve a intentar */
    private void deliverPendingShare(int attempt) {
        if (pendingShare == null || webView == null || attempt > 20) return;
        final JSONObject share = pendingShare;
        webView.postDelayed(() -> {
            if (webView == null) return;
            webView.evaluateJavascript("(function(){if(window.Whider&&Whider.App&&Whider.App.receiveShare){Whider.App.receiveShare(" + share.toString() + ");return true;}return false;})()",
                    value -> { if ("true".equals(value)) { if (share == pendingShare) pendingShare = null; } else deliverPendingShare(attempt + 1); });
        }, attempt == 0 ? 900 : 600);
    }

    /** Entrega la invitación a la web; si aún está cargando, lo vuelve a intentar */
    private void deliverPendingLink(int attempt) {
        if (pendingLink == null || webView == null || attempt > 20) return;
        final String link = pendingLink;
        webView.postDelayed(() -> {
            if (webView == null) return;
            webView.evaluateJavascript("(function(){if(window.WhiderOpenLink&&window.Whider&&Whider.App){WhiderOpenLink(" + JSONObject.quote(link) + ");return true;}return false;})()",
                    value -> { if ("true".equals(value)) { if (link.equals(pendingLink)) pendingLink = null; } else deliverPendingLink(attempt + 1); });
        }, attempt == 0 ? 700 : 600);
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (live.get() == this) live = new WeakReference<>(null);
        authTab.release(this);
        if (webView != null) {
            webView.removeJavascriptInterface("WhiderAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /* ----- Adjuntos del Cuaderno ----- */
    /** Nombre válido en cualquier sistema de archivos (sin rutas) */
    static String safeFileName(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", " ").replaceAll("\\s+", " ").trim();
        if (n.isEmpty() || n.matches("\\.+")) n = "archivo";
        if (n.length() > 120) {
            int dot = n.lastIndexOf('.');
            String ext = dot > 0 && n.length() - dot <= 9 ? n.substring(dot) : "";
            n = n.substring(0, 120 - ext.length()).trim() + ext;
        }
        return n;
    }

    static String safeMime(String mime) {
        String m = mime == null ? "" : mime.toLowerCase(Locale.ROOT).trim();
        return m.matches("[a-z0-9.+-]+/[a-z0-9.+-]+") ? m : "application/octet-stream";
    }

    /** Las copias para abrir con otra app se borran pasado un día */
    private static void pruneAttachmentCache(File dir) {
        File[] old = dir.listFiles();
        if (old == null) return;
        long limit = System.currentTimeMillis() - 24L * 3600 * 1000;
        for (File f : old) if (f.isFile() && f.lastModified() < limit) //noinspection ResultOfMethodCallIgnored
            f.delete();
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private boolean openExternally(Uri uri) {
        if (uri == null || "file".equals(uri.getScheme())) return false;
        if (ASSET_HOST.equals(uri.getHost())) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            // Sin aplicación capaz de abrir el enlace
        }
        return true;
    }

    private String notificationPermissionState() {
        if (Notifier.canPost(this)) return "granted";
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this,
                Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            boolean asked = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(PREF_ASKED_NOTIF, false);
            return asked ? "denied" : "default";
        }
        return NotificationManagerCompat.from(this).areNotificationsEnabled() ? "granted" : "denied";
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA) {
            boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingCamera != null) {
                if (ok) pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else pendingCamera.deny();
                pendingCamera = null;
            }
            return;
        }
        if (requestCode != REQ_NOTIFICATIONS || webView == null) return;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        webView.evaluateJavascript(
                "window.Whider&&Whider.Notify&&Whider.Notify.onNativePermissionResult(" + granted + ");", null);
    }

    /** Antes de Android 10 se elige dónde guardar un archivo: la página tiene que saber si al final se guardó */
    private void fileSaved(boolean ok) {
        if (webView != null) webView.evaluateJavascript("window.Whider&&Whider.U&&Whider.U.onSaved&&Whider.U.onSaved(" + ok + ");", null);
    }

    private void vibratePattern(long[] pattern) {
        Vibrator v;
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            v = vm != null ? vm.getDefaultVibrator() : null;
        } else {
            v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        }
        if (v == null || !v.hasVibrator()) return;
        if (Build.VERSION.SDK_INT >= 26) {
            if (pattern.length == 1) v.vibrate(VibrationEffect.createOneShot(pattern[0], VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(VibrationEffect.createWaveform(pattern, -1));
        } else {
            v.vibrate(pattern, -1);
        }
    }

    private void sendGoogleResult(String idToken, String kind, String detail) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String js = "window.Whider&&Whider.Auth&&Whider.Auth.onNativeGoogle("
                    + (idToken == null ? "null" : JSONObject.quote(idToken)) + ","
                    + (kind == null ? "null" : JSONObject.quote(kind)) + ","
                    + (detail == null ? "null" : JSONObject.quote(detail)) + ");";
            webView.evaluateJavascript(js, null);
        });
    }

    /**
     * Android informa algunos errores de configuración (huella SHA-1 o paquete no registrados:
     * "[16] Account reauth failed", "[10] Developer console is not set up correctly") como si
     * el usuario hubiera cancelado. Se distinguen para que la app ofrezca entrar en el navegador.
     * "[16] Cancelled by user" lleva el mismo número, pero ahí sí se ha cerrado la lista de cuentas.
     */
    private static String classifyGoogleError(GetCredentialException e) {
        String msg = String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT);
        if (e instanceof NoCredentialException) return "no-account";
        if (msg.contains("cancelled by") || msg.contains("canceled by")) return "cancelled";
        if (msg.contains("[16]") || msg.contains("reauth") || msg.contains("[10]") || msg.contains("developer")
                || msg.contains("not set up") || msg.contains("[28444]")) return "config";
        if (e instanceof GetCredentialCancellationException) return "cancelled";
        return "unavailable";
    }

    /** Inicio de sesión con Google con el selector nativo de cuentas (Credential Manager) */
    private void startGoogleSignIn(String webClientId) {
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(webClientId).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        Executor executor = ContextCompat.getMainExecutor(this);
        credentialManager.getCredentialAsync(this, request, null, executor,
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse response) {
                        Credential credential = response.getCredential();
                        if (credential instanceof CustomCredential
                                && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                            try {
                                GoogleIdTokenCredential google = GoogleIdTokenCredential.createFrom(credential.getData());
                                sendGoogleResult(google.getIdToken(), null, null);
                            } catch (Exception e) {
                                sendGoogleResult(null, "unavailable", "Token no válido: " + e.getMessage());
                            }
                        } else {
                            sendGoogleResult(null, "unavailable", "Credencial inesperada: " + credential.getType());
                        }
                    }

                    @Override
                    public void onError(GetCredentialException e) {
                        sendGoogleResult(null, classifyGoogleError(e), e.getClass().getSimpleName() + ": " + e.getMessage());
                    }
                });
    }

    /** Puente expuesto a JavaScript como window.WhiderAndroid */
    private class WhiderBridge {

        /* ----- Almacén nativo: espejo de los datos para que nunca se pierdan ----- */
        @JavascriptInterface
        public String storeGet(String key) {
            return getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(key, null);
        }

        @JavascriptInterface
        public void storeSet(String key, String value) {
            SharedPreferences.Editor e = getSharedPreferences(STORE, Context.MODE_PRIVATE).edit();
            if (value == null) e.remove(key); else e.putString(key, value);
            e.apply();
        }

        /** Los nombres de todo lo guardado (JSON): con ellos la web se pone al día al abrir (js/core/disk.js) */
        @JavascriptInterface
        public String storeKeys() {
            return new JSONArray(getSharedPreferences(STORE, Context.MODE_PRIVATE).getAll().keySet()).toString();
        }

        /** Varios cambios de una vez, sin bloquear (Android los escribe en disco enseguida, en segundo plano) */
        @JavascriptInterface
        public boolean storeSetMany(String json) {
            try {
                JSONObject batch = new JSONObject(json);
                SharedPreferences.Editor e = getSharedPreferences(STORE, Context.MODE_PRIVATE).edit();
                Iterator<String> keys = batch.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    if (batch.isNull(k)) e.remove(k); else e.putString(k, batch.getString(k));
                }
                e.apply();
                return true;
            } catch (Exception ignored) {
                return false;   // Lote no válido: sigue pendiente en la web
            }
        }

        /**
         * Desde dónde se instaló la app: «com.android.vending» si viene de Google Play (que ya la actualiza);
         * vacío si se instaló el APK a mano (entonces la app mira en GitHub si hay una versión nueva).
         */
        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public String installer() {
            try {
                PackageManager pm = getPackageManager();
                String who = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                        ? pm.getInstallSourceInfo(getPackageName()).getInstallingPackageName()
                        : pm.getInstallerPackageName(getPackageName());
                return who == null ? "" : who;
            } catch (Exception e) {
                return "";
            }
        }

        /** Tema claro u oscuro de la app: los iconos de las barras del sistema y el fondo, a juego */
        @JavascriptInterface
        public void setLightBars(boolean light) {
            runOnUiThread(() -> {
                WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                bars.setAppearanceLightStatusBars(light);
                bars.setAppearanceLightNavigationBars(light);
                int bg = light ? APP_BG_LIGHT : APP_BG;
                if (webView != null) webView.setBackgroundColor(bg);
                // Detrás de las barras del sistema se ve el contenedor (la web va dentro de sus márgenes)
                if (rootView != null) rootView.setBackgroundColor(bg);
                SharedPreferences p = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                if (p.getBoolean(PREF_LIGHT, false) != light) {
                    p.edit().putBoolean(PREF_LIGHT, light).apply();
                    // El widget «Hoy», con el mismo tema
                    TodayWidget.refresh(getApplicationContext());
                }
            });
        }

        /** Idioma de la app (js/core/i18n.js): el canal de avisos, el widget y los mensajes nativos, a juego */
        @JavascriptInterface
        public void setLang(String lang) {
            if (!Lang.set(MainActivity.this, lang)) return;
            Notifier.ensureChannel(MainActivity.this);
            TodayWidget.refresh(MainActivity.this);
        }

        /** Tamaño de letra del sistema (1 = normal): la app adapta su tamaño de texto la primera vez */
        @JavascriptInterface
        public float fontScale() {
            return getResources().getConfiguration().fontScale;
        }

        /* ----- Migración desde la versión anterior (origen file://) ----- */
        @JavascriptInterface
        public boolean migrationPending() {
            return !getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(PREF_MIGRATED, false);
        }

        @JavascriptInterface
        public void migrationDone() {
            getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(PREF_MIGRATED, true).commit();
            runOnUiThread(() -> { if (webView != null) webView.loadUrl(APP_URL); });
        }

        /* ----- Cuentas: Google ----- */
        @JavascriptInterface
        public void googleSignIn(String webClientId) {
            if (webClientId == null || webClientId.trim().isEmpty()) { sendGoogleResult(null, "client", null); return; }
            runOnUiThread(() -> startGoogleSignIn(webClientId.trim()));
        }

        /* ----- Cuentas: Microsoft y Apple (página /entrar/ de la web) ----- */
        /** Solo la página de acceso de la web de WHIDER, en https */
        private Uri authUri(String url) {
            if (url == null) return null;
            Uri uri = Uri.parse(url);
            String path = uri.getPath();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || path == null || !path.startsWith("/entrar")) return null;
            return uri;
        }

        @JavascriptInterface
        public void openAuth(String url) {
            final Uri uri = authUri(url);
            if (uri != null) runOnUiThread(() -> authTab.open(MainActivity.this, uri));
        }

        @JavascriptInterface
        public void prepareAuth(String url) {
            final Uri uri = authUri(url);
            if (uri != null) runOnUiThread(() -> authTab.prepare(MainActivity.this, uri));
        }

        @JavascriptInterface
        public void googleSignOut() {
            credentialManager.clearCredentialStateAsync(new ClearCredentialStateRequest(), null,
                    ContextCompat.getMainExecutor(MainActivity.this),
                    new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override public void onResult(Void result) { }
                        @Override public void onError(ClearCredentialException e) { }
                    });
        }

        @JavascriptInterface
        public String getNotificationPermission() {
            return notificationPermissionState();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                String state = notificationPermissionState();
                if (Build.VERSION.SDK_INT >= 33 && "default".equals(state)) {
                    SharedPreferences.Editor e = getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
                    e.putBoolean(PREF_ASKED_NOTIF, true).apply();
                    ActivityCompat.requestPermissions(MainActivity.this,
                            new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS);
                } else if (!"granted".equals(state)) {
                    // Denegado de forma permanente: abrir los ajustes de notificaciones de la app
                    Intent intent = new Intent();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent.setAction(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        intent.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
                    } else {
                        intent.setAction(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        intent.setData(Uri.fromParts("package", getPackageName(), null));
                    }
                    try { startActivity(intent); } catch (ActivityNotFoundException ignored) { }
                } else if (webView != null) {
                    webView.evaluateJavascript(
                            "window.Whider&&Whider.Notify&&Whider.Notify.onNativePermissionResult(true);", null);
                }
            });
        }

        /** Compartir un texto (enlace de invitación) con el menú de Android */
        @JavascriptInterface
        public void shareText(String text) {
            if (text == null) return;
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text);
                try { startActivity(Intent.createChooser(send, Lang.str(MainActivity.this, R.string.share_invite))); } catch (ActivityNotFoundException ignored) { }
            });
        }

        /**
         * Lo que hay copiado en el teléfono ({ text, html }), para «Pegar debajo» del Cuaderno: la vista web no deja leerlo.
         * Solo se lee al tocar esa opción, y desde Android 12 el sistema lo dice.
         */
        @JavascriptInterface
        public String clipboard() {
            JSONObject o = new JSONObject();
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                ClipData clip = cm == null ? null : cm.getPrimaryClip();
                ClipData.Item it = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0);
                if (it != null && it.getText() != null) o.put("text", it.getText().toString());
                if (it != null && it.getHtmlText() != null) o.put("html", it.getHtmlText());
            } catch (Exception ignored) { }
            return o.toString();
        }

        /** ¿Se puede guardar en Descargas sin preguntar ni pedir permisos? Desde Android 10 */
        @JavascriptInterface
        public boolean canBackup() {
            return Build.VERSION.SDK_INT >= 29;
        }

        /**
         * Copia automática del día (Android 10 o posterior): Descargas › WHIDER › Copias, sin preguntar y sin
         * permisos. Se guardan las 7 últimas y siguen ahí aunque se desinstale la app.
         */
        @JavascriptInterface
        public boolean backupWrite(String name, String json) {
            if (!canBackup() || name == null || json == null) return false;
            if (!name.matches("whider-copia-auto-\\d{4}-\\d{2}-\\d{2}\\.json")) return false;
            ContentResolver cr = getContentResolver();
            Uri base = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
            String dir = Environment.DIRECTORY_DOWNLOADS + "/WHIDER/Copias/";
            String where = MediaStore.MediaColumns.RELATIVE_PATH + "=? AND " + MediaStore.MediaColumns.DISPLAY_NAME;
            Uri item = null;
            try {
                // La del mismo día se sustituye
                cr.delete(base, where + "=?", new String[] { dir, name });
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, dir);
                v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                item = cr.insert(base, v);
                if (item == null) return false;
                try (OutputStream out = cr.openOutputStream(item)) {
                    if (out == null) throw new IllegalStateException("sin destino");
                    out.write(json.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                }
                v.clear();
                v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                cr.update(item, v, null, null);
                // Solo las 7 más recientes (los nombres llevan la fecha)
                try (Cursor c = cr.query(base, new String[] { MediaStore.MediaColumns._ID }, where + " LIKE ?",
                        new String[] { dir, "whider-copia-auto-%" }, MediaStore.MediaColumns.DISPLAY_NAME + " DESC")) {
                    int n = 0;
                    while (c != null && c.moveToNext()) {
                        if (++n > 7) cr.delete(ContentUris.withAppendedId(base, c.getLong(0)), null, null);
                    }
                }
                return true;
            } catch (Exception e) {
                if (item != null) { try { cr.delete(item, null, null); } catch (Exception ignored) { } }
                return false;
            }
        }

        /** Abrir un enlace web en el navegador del sistema (p. ej. la política de privacidad) */
        @JavascriptInterface
        public void openUrl(String url) {
            if (url == null) return;
            final Uri uri = Uri.parse(url);
            final String scheme = uri.getScheme();
            if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return;
            runOnUiThread(() -> openExternally(uri));
        }

        /** Abrir un adjunto del Cuaderno con otra aplicación (visor de PDF, Word, Excel…) */
        @JavascriptInterface
        public void openFile(String name, String mime, String base64) {
            if (base64 == null) return;
            final String fileName = safeFileName(name), type = safeMime(mime);
            io.execute(() -> {
                try {
                    File dir = new File(getCacheDir(), "adjuntos");
                    if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("sin carpeta");
                    pruneAttachmentCache(dir);
                    File file = new File(dir, fileName);
                    try (FileOutputStream out = new FileOutputStream(file)) { out.write(Base64.decode(base64, Base64.DEFAULT)); }
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", file);
                    runOnUiThread(() -> {
                        Intent view = new Intent(Intent.ACTION_VIEW);
                        view.setDataAndType(uri, type);
                        view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        try { startActivity(Intent.createChooser(view, Lang.str(MainActivity.this, R.string.open_with, fileName))); }
                        catch (ActivityNotFoundException e) { toast(Lang.str(MainActivity.this, R.string.no_app)); }
                    });
                } catch (Exception e) {
                    runOnUiThread(() -> toast(Lang.str(MainActivity.this, R.string.file_open_failed)));
                }
            });
        }

        /** Guardar un adjunto: en Descargas/WHIDER (Android 10 o posterior) o donde elijas (versiones anteriores) */
        @JavascriptInterface
        public void saveFile(String name, String mime, String base64) {
            if (base64 == null) return;
            final String fileName = safeFileName(name), type = safeMime(mime);
            if (Build.VERSION.SDK_INT < 29) {
                io.execute(() -> {
                    byte[] data;
                    try { data = Base64.decode(base64, Base64.DEFAULT); } catch (Exception e) { runOnUiThread(() -> { toast(Lang.str(MainActivity.this, R.string.file_save_failed)); fileSaved(false); }); return; }
                    runOnUiThread(() -> {
                        pendingSave = data;
                        pendingSaveMime = type;
                        try { saveDocument.launch(fileName); } catch (Exception e) { pendingSave = null; toast(Lang.str(MainActivity.this, R.string.file_save_failed)); fileSaved(false); }
                    });
                });
                return;
            }
            io.execute(() -> {
                ContentResolver cr = getContentResolver();
                Uri item = null;
                try {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/WHIDER");
                    v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    item = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (item == null) throw new IllegalStateException("sin destino");
                    try (OutputStream out = cr.openOutputStream(item)) {
                        if (out == null) throw new IllegalStateException("sin destino");
                        out.write(Base64.decode(base64, Base64.DEFAULT));
                    }
                    v.clear();
                    v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    cr.update(item, v, null, null);
                    runOnUiThread(() -> toast(Lang.str(MainActivity.this, R.string.saved_downloads)));
                } catch (Exception e) {
                    if (item != null) { try { cr.delete(item, null, null); } catch (Exception ignored) { } }
                    runOnUiThread(() -> toast(Lang.str(MainActivity.this, R.string.file_save_failed)));
                }
            });
        }

        @JavascriptInterface
        public void showNotification(String title, String body, String tag) {
            Notifier.show(MainActivity.this, tag, title, body, true);
        }

        /** Recordatorios programados para cuando la app está cerrada */
        @JavascriptInterface
        public void syncReminders(String json) {
            ReminderReceiver.schedule(getApplicationContext(), json);
        }

        /** Avisos a la hora exacta: "granted", "denied" o "unneeded" (antes de Android 12 no hace falta permiso) */
        @JavascriptInterface
        public String exactAlarms() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return "unneeded";
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            return am != null && ReminderReceiver.canExact(am) ? "granted" : "denied";
        }

        /** Abre el ajuste del sistema «Alarmas y recordatorios» de WHIDER */
        @JavascriptInterface
        public void requestExactAlarms() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getPackageName())));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, Lang.str(MainActivity.this, R.string.open_settings_hint), Toast.LENGTH_LONG).show();
                }
            });
        }

        /** Widget «Hoy»: la web le pasa las tareas (JSON) y se vuelve a pintar */
        @JavascriptInterface
        public void updateWidget(String json) {
            TodayWidget.save(getApplicationContext(), json);
        }

        /** Lo marcado en el widget con la app cerrada o detrás (JSON [{id, done, at}]); la web lo aplica y se vacía */
        @JavascriptInterface
        public String takeWidgetActions() {
            return TodayWidget.takeActions(getApplicationContext());
        }

        /** Vibración nativa: patrón JSON en milisegundos, p. ej. [20,40,20] */
        @JavascriptInterface
        public void vibrate(String json) {
            try {
                JSONArray arr = new JSONArray(json);
                if (arr.length() == 0) return;
                long[] pattern;
                if (arr.length() == 1) {
                    pattern = new long[]{Math.min(1000, Math.max(1, arr.getLong(0)))};
                } else {
                    // Formato web [vibra, pausa, vibra…] → formato Android [espera, vibra, pausa…]
                    pattern = new long[arr.length() + 1];
                    pattern[0] = 0;
                    for (int i = 0; i < arr.length(); i++) pattern[i + 1] = Math.min(1000, Math.max(0, arr.getLong(i)));
                }
                runOnUiThread(() -> vibratePattern(pattern));
            } catch (Exception ignored) {
                // Patrón no válido
            }
        }
    }
}
