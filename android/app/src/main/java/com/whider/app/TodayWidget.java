package com.whider.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Bundle;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.format.DateFormat;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Widget «Hoy»: la fecha, el progreso del día y tus tareas, de lo más importante a lo menos.
 *  - Toca el círculo de una tarea para completarla (o para deshacerlo) sin abrir la app; toca su nombre para abrirla.
 *  - La web manda la lista cada vez que cambia (window.WhiderAndroid.updateWidget) con las de hoy, las vencidas y las de
 *    la próxima semana; aquí se decide qué toca hoy, así el widget sigue al día después de medianoche aunque la app no
 *    se abra (se repinta cada 30 minutos).
 *  - Lo que se marca aquí se guarda en una cola: la web lo aplica al abrirse, o enseguida si ya estaba abierta detrás.
 *  - Caben tantas tareas como permite el tamaño del widget (hasta 8); las demás, en «+N más».
 *  - Con el tema de la app: claro u oscuro (MainActivity guarda el último que pidió la web).
 */
public class TodayWidget extends AppWidgetProvider {

    static final String ACTION_TOGGLE = "com.whider.app.WIDGET_TOGGLE";
    private static final String EXTRA_ID = "task_id";
    private static final String PREFS = "whider_widget";
    private static final String KEY = "today";
    private static final String KEY_ACTIONS = "actions";
    private static final int MAX_ROWS = 8;
    private static final int MAX_QUEUE = 300;

    private static final int[] ROW = {R.id.w_r1, R.id.w_r2, R.id.w_r3, R.id.w_r4, R.id.w_r5, R.id.w_r6, R.id.w_r7, R.id.w_r8};
    private static final int[] CHK = {R.id.w_c1, R.id.w_c2, R.id.w_c3, R.id.w_c4, R.id.w_c5, R.id.w_c6, R.id.w_c7, R.id.w_c8};
    private static final int[] TXT = {R.id.w_t1, R.id.w_t2, R.id.w_t3, R.id.w_t4, R.id.w_t5, R.id.w_t6, R.id.w_t7, R.id.w_t8};
    private static final int[] META = {R.id.w_m1, R.id.w_m2, R.id.w_m3, R.id.w_m4, R.id.w_m5, R.id.w_m6, R.id.w_m7, R.id.w_m8};

    /** Círculos sin hacer según la importancia: normal, urgente, importante y destacada (css/tokens.css) */
    private static final int[] RING = {R.drawable.widget_ring_0, R.drawable.widget_ring_1, R.drawable.widget_ring_2, R.drawable.widget_ring_3};
    private static final int[] RING_L = {R.drawable.widget_ring_0_l, R.drawable.widget_ring_1_l, R.drawable.widget_ring_2_l, R.drawable.widget_ring_3_l};

    /** Colores del texto: principal, secundario, tachado y vencido (los de la app, oscuro y claro) */
    private static final int[] DARK = {0xFFECEDEF, 0xFF9EA3AB, 0xFF7A808A, 0xFFFF6961};
    private static final int[] LIGHT = {0xFF14161A, 0xFF585E68, 0xFF9AA1AB, 0xFFD70015};

    /** Una tarea tal como la manda la web (js/app.js, pushWidget) */
    static final class Item {
        String id = "", text = "", date = "", time = "", tl = "", prio = "", on = "";
        boolean done, routine, doing, late, otherDay;
        int order, group;
    }

    /** Lo que enseña el widget en un momento dado: se calcula sin pintar nada (y se puede comprobar sin Android) */
    static final class Plan {
        final List<Item> list = new ArrayList<>();
        int total, done, pending;
        boolean known;
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Guarda la lista que manda la web (sin perder lo marcado aquí que aún no ha recogido) y repinta los widgets */
    static void save(Context ctx, String json) {
        synchronized (TodayWidget.class) {
            SharedPreferences p = prefs(ctx);
            String data = json == null ? "{}" : json;
            String queue = p.getString(KEY_ACTIONS, "[]");
            if (!"[]".equals(queue)) data = overlay(data, queue, ymd(Calendar.getInstance()));
            p.edit().putString(KEY, data).apply();
        }
        refresh(ctx);
    }

    /** Repinta los widgets que haya en la pantalla de inicio (al cambiar la lista, el idioma o el tema de la app) */
    static void refresh(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        if (m == null) return;
        for (int id : m.getAppWidgetIds(new ComponentName(ctx, TodayWidget.class))) render(ctx, m, id);
    }

    /** La cola de lo marcado en el widget (JSON: [{id, done, at}]); se vacía al leerla */
    static String takeActions(Context ctx) {
        synchronized (TodayWidget.class) {
            SharedPreferences p = prefs(ctx);
            String q = p.getString(KEY_ACTIONS, "[]");
            if (!"[]".equals(q)) p.edit().remove(KEY_ACTIONS).apply();
            return q;
        }
    }

    /** ¿Hay algo marcado en el widget que la web aún no ha aplicado? */
    static boolean hasActions(Context ctx) {
        synchronized (TodayWidget.class) {
            return !"[]".equals(prefs(ctx).getString(KEY_ACTIONS, "[]"));
        }
    }

    /** ¿Se ha completado en el widget una tarea que la web aún cree pendiente? (para no avisar de algo ya hecho) */
    static boolean doneHere(Context ctx, String id) {
        synchronized (TodayWidget.class) {
            return doneIn(prefs(ctx).getString(KEY_ACTIONS, "[]"), id);
        }
    }

    /** Lo último que dice la cola de esa tarea: hecha (true), o pendiente o sin tocar (false) */
    static boolean doneIn(String queue, String id) {
        boolean done = false;
        try {
            JSONArray q = new JSONArray(queue);
            for (int i = 0; i < q.length(); i++) {
                JSONObject a = q.optJSONObject(i);
                if (a != null && id.equals(a.optString("id"))) done = a.optBoolean("done", false);
            }
        } catch (Exception ignored) {
            // Cola no válida: se avisa igualmente
        }
        return done;
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(ctx, m, id);
    }

    /** Al cambiar el tamaño del widget caben más o menos tareas */
    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager m, int id, Bundle options) {
        render(ctx, m, id);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent != null && ACTION_TOGGLE.equals(intent.getAction())) {
            String id = intent.getStringExtra(EXTRA_ID);
            if (id != null && !id.isEmpty() && toggle(ctx, id)) {
                refresh(ctx);
                MainActivity.widgetActionsWaiting();
            }
            return;
        }
        super.onReceive(ctx, intent);
    }

    /** Completa (o deshace) una tarea: se ve al momento en el widget y queda en la cola para la web */
    private static boolean toggle(Context ctx, String id) {
        synchronized (TodayWidget.class) {
            SharedPreferences p = prefs(ctx);
            String[] r = toggled(p.getString(KEY, "{}"), p.getString(KEY_ACTIONS, "[]"), id, ymd(Calendar.getInstance()), System.currentTimeMillis());
            if (r == null) return false;
            p.edit().putString(KEY, r[0]).putString(KEY_ACTIONS, r[1]).apply();
            return true;
        }
    }

    /** Hecha hoy (como en la app: sigue a la vista, tachada; una de cada día que venía de ayer cuenta para hoy) o pendiente */
    private static void mark(JSONObject t, boolean done, String today) throws JSONException {
        t.put("done", done);
        if (done) {
            t.put("on", today);
            String d = t.optString("date", "");
            if (t.optBoolean("r", false) && !d.isEmpty() && d.compareTo(today) < 0) t.put("date", today);
        } else {
            t.remove("on");
        }
    }

    /** Completar o deshacer la tarea id: {lista nueva, cola nueva}; null si no está en la lista */
    static String[] toggled(String data, String queue, String id, String today, long at) {
        try {
            JSONObject o = new JSONObject(data == null ? "{}" : data);
            JSONArray arr = o.optJSONArray("tasks");
            if (arr == null) return null;
            JSONObject hit = null;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject t = arr.optJSONObject(i);
                if (t != null && id.equals(t.optString("id"))) { hit = t; break; }
            }
            if (hit == null) return null;
            boolean done = !hit.optBoolean("done", false);
            mark(hit, done, today);
            JSONArray q;
            try {
                q = new JSONArray(queue == null ? "[]" : queue);
            } catch (Exception e) {
                q = new JSONArray();
            }
            JSONArray next = new JSONArray();
            for (int i = Math.max(0, q.length() - MAX_QUEUE); i < q.length(); i++) {
                JSONObject a = q.optJSONObject(i);
                if (a != null && !id.equals(a.optString("id"))) next.put(a);
            }
            next.put(new JSONObject().put("id", id).put("done", done).put("at", at));
            return new String[]{o.toString(), next.toString()};
        } catch (Exception e) {
            return null;
        }
    }

    /** Aplica a una lista recién llegada de la web lo que se marcó en el widget y la web aún no ha recogido */
    static String overlay(String json, String queue, String today) {
        try {
            JSONArray q = new JSONArray(queue);
            JSONObject o = new JSONObject(json);
            JSONArray arr = o.optJSONArray("tasks");
            if (arr == null || q.length() == 0) return json;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject t = arr.optJSONObject(i);
                if (t == null) continue;
                String id = t.optString("id");
                for (int k = 0; k < q.length(); k++) {
                    JSONObject a = q.optJSONObject(k);
                    if (a != null && id.equals(a.optString("id"))) mark(t, a.optBoolean("done"), today);
                }
            }
            return o.toString();
        } catch (Exception e) {
            return json;
        }
    }

    /* ---------- Toques ---------- */
    private static PendingIntent open(Context ctx, String screen, int code) {
        Intent i = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        i.putExtra(MainActivity.EXTRA_OPEN_SCREEN, screen);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent openTask(Context ctx, String id, int row) {
        Intent i = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        i.putExtra(MainActivity.EXTRA_OPEN_TASK, id);
        return PendingIntent.getActivity(ctx, 200 + row, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent toggleIntent(Context ctx, String id, int row) {
        Intent i = new Intent(ctx, TodayWidget.class).setAction(ACTION_TOGGLE).putExtra(EXTRA_ID, id);
        return PendingIntent.getBroadcast(ctx, 100 + row, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /* ---------- Fechas ---------- */
    private static String ymd(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    private static String plusDays(Calendar base, int n) {
        Calendar c = (Calendar) base.clone();
        c.add(Calendar.DAY_OF_MONTH, n);
        return ymd(c);
    }

    private static String capitalize(String s, Locale loc) {
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(loc) + s.substring(1);
    }

    /** «Mañana» o «mar 15» para las de los próximos días */
    private static String dayLabel(Context lc, Locale loc, String date, String tomorrow) {
        if (date.equals(tomorrow)) return lc.getString(R.string.widget_tomorrow);
        try {
            String[] p = date.split("-");
            Calendar c = Calendar.getInstance();
            c.clear();
            c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]));
            return new SimpleDateFormat(DateFormat.getBestDateTimePattern(loc, "EEEd"), loc).format(c.getTime());
        } catch (Exception e) {
            return date;
        }
    }

    private static int prioIndex(String p) {
        switch (p) {
            case "danger": return 1;
            case "purple": return 2;
            case "star": return 3;
            default: return 0;
        }
    }

    /* ---------- Tamaño ---------- */
    /** Alto (dp) que queda para las tareas: el del widget menos los márgenes, la cabecera, la barra y el aviso */
    private static float spaceForRows(Context ctx, AppWidgetManager m, int wid, boolean progress, boolean message) {
        Configuration cfg = ctx.getResources().getConfiguration();
        float fs = Math.max(0.8f, cfg.fontScale);
        int h = 0;
        try {
            Bundle o = m.getAppWidgetOptions(wid);
            boolean land = cfg.orientation == Configuration.ORIENTATION_LANDSCAPE;
            if (o != null) h = o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        } catch (Exception ignored) {
            h = 0;
        }
        if (h <= 0) h = 180;
        float used = 22 + 42 * fs;
        if (progress) used += 8 + 16 * fs;
        if (message) used += 10 + 19 * fs;
        return h - used;
    }

    /**
     * Qué enseña el widget ahora: lo empezado, lo de hoy y lo vencido (lo más importante primero), las de cada día, las
     * de los próximos días (si así se eligió en Ajustes) y, al final, las hechas hoy. raw: la lista que mandó la web.
     */
    static Plan plan(String raw, Calendar now) {
        Plan pl = new Plan();
        String today = ymd(now), horizon = plusDays(now, 7);
        String nowHM = String.format(Locale.US, "%02d:%02d", now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE));
        JSONObject o;
        try {
            o = new JSONObject(raw == null ? "{}" : raw);
        } catch (Exception e) {
            o = null;
        }
        // Lo que guardó una versión anterior de la app (sin «v»: otro formato) no vale; hasta que la app mande lo nuevo,
        // el widget pide abrirla en lugar de decir que no hay nada
        JSONArray arr = o == null || o.optInt("v", 1) < 2 ? null : o.optJSONArray("tasks");
        pl.known = arr != null;
        boolean showNext = o != null && "next".equals(o.optString("show"));
        boolean showDone = o == null || o.optBoolean("showDone", true);

        List<Item> pending = new ArrayList<>(), doneToday = new ArrayList<>();
        for (int i = 0; arr != null && i < arr.length(); i++) {
            JSONObject t = arr.optJSONObject(i);
            if (t == null) continue;
            Item it = new Item();
            it.id = t.optString("id", "");
            it.text = t.optString("text", "");
            it.date = t.optString("date", "");
            it.time = t.optString("time", "");
            it.tl = t.optString("tl", "");
            it.prio = t.optString("prio", "");
            it.done = t.optBoolean("done", false);
            it.routine = t.optBoolean("r", false);
            it.doing = t.optBoolean("doing", false);
            it.order = t.optInt("o", i);
            it.on = t.optString("on", "");
            if (it.id.isEmpty() || it.text.isEmpty()) continue;
            String d = it.date;
            // Las de cada día que quedaron sin hacer pasan a hoy (como hace la app al abrirse)
            if (it.routine && !it.done && !d.isEmpty() && d.compareTo(today) < 0) d = today;
            boolean isToday = d.equals(today);
            if (isToday) {
                pl.total++;
                if (it.done) pl.done++;
            }
            // Las hechas hoy (también las que eran de otro día), al final y tachadas
            if (it.done) {
                if (isToday || it.on.equals(today)) doneToday.add(it);
                continue;
            }
            int cmp = d.isEmpty() ? 1 : d.compareTo(today);
            if (cmp < 0) {
                it.late = true;
                it.otherDay = true;
                it.group = it.doing ? 0 : 1;
            } else if (cmp == 0) {
                it.late = !it.time.isEmpty() && nowHM.compareTo(it.time) >= 0;
                it.group = it.doing ? 0 : it.routine ? 2 : 1;
            } else if (it.doing) {
                it.group = 0;
            } else if (showNext && !d.isEmpty() && d.compareTo(horizon) <= 0) {
                it.group = 3;
                it.otherDay = true;
            } else {
                continue;
            }
            it.date = d;
            pending.add(it);
        }
        // Lo empezado; lo de hoy y lo vencido; las de cada día; los próximos días (por fecha). Dentro, el orden de la web
        Collections.sort(pending, (a, b) -> {
            if (a.group != b.group) return a.group - b.group;
            if (a.group == 3 && !a.date.equals(b.date)) return a.date.compareTo(b.date);
            return a.order - b.order;
        });
        Collections.sort(doneToday, (a, b) -> a.order - b.order);
        pl.pending = pending.size();
        pl.list.addAll(pending);
        if (showDone) pl.list.addAll(doneToday);
        return pl;
    }

    /* ---------- Pintar ---------- */
    static void render(Context ctx, AppWidgetManager m, int wid) {
        Context lc = Lang.ctx(ctx);
        Locale loc = Locale.forLanguageTag(Lang.get(ctx));
        boolean light = ctx.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE).getBoolean(MainActivity.PREF_LIGHT, false);
        int[] col = light ? LIGHT : DARK;
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_today);

        // Con el tema de la app
        v.setInt(R.id.w_root, "setBackgroundResource", light ? R.drawable.widget_bg_light : R.drawable.widget_bg);
        v.setInt(R.id.w_add, "setBackgroundResource", light ? R.drawable.widget_add_bg_light : R.drawable.widget_add_bg);
        v.setImageViewResource(R.id.w_add, light ? R.drawable.widget_add_light : R.drawable.widget_add);
        v.setTextColor(R.id.w_title, col[0]);
        for (int id : new int[]{R.id.w_date, R.id.w_count, R.id.w_empty, R.id.w_more}) v.setTextColor(id, col[1]);

        // Cabecera: «Hoy» y la fecha (en el idioma de la app)
        Calendar now = Calendar.getInstance();
        String today = ymd(now), tomorrow = plusDays(now, 1);
        v.setTextViewText(R.id.w_title, lc.getString(R.string.widget_title));
        String dateText;
        try {
            dateText = capitalize(new SimpleDateFormat(DateFormat.getBestDateTimePattern(loc, "EEEEdMMMM"), loc).format(now.getTime()), loc);
        } catch (Exception e) {
            dateText = today;
        }
        v.setTextViewText(R.id.w_date, dateText);
        v.setContentDescription(R.id.w_head, lc.getString(R.string.widget_open));
        v.setContentDescription(R.id.w_add, lc.getString(R.string.widget_add));

        // Lo que toca enseñar ahora
        Plan pl = plan(prefs(ctx).getString(KEY, "{}"), now);
        List<Item> list = pl.list;
        int total = pl.total, done = pl.done;

        // El progreso de hoy
        if (total > 0) {
            v.setViewVisibility(R.id.w_progrow, View.VISIBLE);
            v.setViewVisibility(R.id.w_prog, light ? View.GONE : View.VISIBLE);
            v.setViewVisibility(R.id.w_prog_l, light ? View.VISIBLE : View.GONE);
            v.setProgressBar(light ? R.id.w_prog_l : R.id.w_prog, total, done, false);
            v.setTextViewText(R.id.w_count, lc.getString(R.string.widget_count_short, done, total));
            v.setContentDescription(R.id.w_count, lc.getString(R.string.widget_count, done, total));
        } else {
            v.setViewVisibility(R.id.w_progrow, View.GONE);
        }

        // Un aviso cuando no queda nada por hacer (o la web aún no ha mandado nada)
        String msg = null;
        if (!pl.known) msg = lc.getString(R.string.widget_open_app);
        else if (pl.pending == 0) msg = lc.getString(total > 0 ? R.string.widget_all_done : R.string.widget_empty);
        v.setViewVisibility(R.id.w_empty, msg == null ? View.GONE : View.VISIBLE);
        if (msg != null) v.setTextViewText(R.id.w_empty, msg);

        // Cuántas caben
        float fs = Math.max(0.8f, ctx.getResources().getConfiguration().fontScale);
        float rowH = Math.max(36f, 20.5f * fs + 10f), moreH = 2f + 18f * fs;
        float space = spaceForRows(ctx, m, wid, total > 0, msg != null);
        int n = list.size(), rows, more;
        int fit = Math.min(MAX_ROWS, Math.max(1, (int) Math.floor(space / rowH)));
        if (n <= fit) {
            rows = n;
            more = 0;
        } else {
            rows = Math.max(1, Math.min(MAX_ROWS, (int) Math.floor((space - moreH) / rowH)));
            more = n - rows;
        }

        for (int i = 0; i < MAX_ROWS; i++) {
            if (i >= rows) {
                v.setViewVisibility(ROW[i], View.GONE);
                continue;
            }
            Item it = list.get(i);
            v.setViewVisibility(ROW[i], View.VISIBLE);
            CharSequence txt = it.text;
            if (it.done) {
                SpannableString s = new SpannableString(it.text);
                s.setSpan(new StrikethroughSpan(), 0, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                txt = s;
            }
            v.setTextViewText(TXT[i], txt);
            v.setTextColor(TXT[i], it.done ? col[2] : col[0]);

            // A la derecha: la hora, «Vencida», el día (las próximas) o ↻ (las de cada día sin hora)
            String meta;
            int metaColor = col[1];
            if (it.done) {
                meta = it.tl;
                metaColor = col[2];
            } else if (it.group == 3) {
                meta = dayLabel(lc, loc, it.date, tomorrow) + (it.tl.isEmpty() ? "" : " · " + it.tl);
            } else if (it.late && it.otherDay) {
                meta = lc.getString(R.string.widget_overdue);
                metaColor = col[3];
            } else if (it.late) {
                meta = it.tl;
                metaColor = col[3];
            } else if (!it.tl.isEmpty()) {
                meta = it.tl;
            } else {
                meta = it.routine ? "↻" : "";
            }
            v.setTextViewText(META[i], meta);
            v.setTextColor(META[i], metaColor);
            v.setViewVisibility(META[i], meta.isEmpty() ? View.GONE : View.VISIBLE);

            int pi = prioIndex(it.prio);
            v.setImageViewResource(CHK[i], it.done ? (light ? R.drawable.widget_check_on_l : R.drawable.widget_check_on) : (light ? RING_L[pi] : RING[pi]));
            v.setContentDescription(CHK[i], lc.getString(it.done ? R.string.widget_undo : R.string.widget_complete, it.text));
            v.setOnClickPendingIntent(CHK[i], toggleIntent(ctx, it.id, i));
            v.setOnClickPendingIntent(ROW[i], openTask(ctx, it.id, i));
        }
        v.setViewVisibility(R.id.w_more, more > 0 ? View.VISIBLE : View.GONE);
        if (more > 0) v.setTextViewText(R.id.w_more, lc.getString(R.string.widget_more, more));

        PendingIntent home = open(ctx, "home", 1);
        v.setOnClickPendingIntent(R.id.w_root, home);
        v.setOnClickPendingIntent(R.id.w_head, home);
        v.setOnClickPendingIntent(R.id.w_empty, home);
        v.setOnClickPendingIntent(R.id.w_more, home);
        v.setOnClickPendingIntent(R.id.w_add, open(ctx, "newtoday", 2));
        m.updateAppWidget(wid, v);
    }
}
