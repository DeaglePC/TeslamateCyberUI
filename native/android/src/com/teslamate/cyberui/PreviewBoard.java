package com.teslamate.cyberui;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapRegionDecoder;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.io.InputStream;
import java.util.Calendar;
import java.util.Locale;

/** First frame while the packaged dashboard starts and syncs. */
final class PreviewBoard extends ScrollView {
    private DashboardPreview snapshot;
    private final TextView name, clock, battery, remaining, mileage, cabin, outside;
    private final View gauge;
    private boolean loading;
    private final Runnable dismiss;
    private final int primary, secondary, accent;
    private final TextView note, connection;
    private final ImageView picture;

    PreviewBoard(Context context, DashboardPreview data, boolean loading, Runnable dismiss) {
        super(context);
        snapshot = data;
        this.dismiss = dismiss;
        primary = data.light ? 0xff15181d : 0xffededf0;
        secondary = data.light ? 0xff5d6570 : 0xffa7aab1;
        accent = data.light ? 0xff1267b5 : 0xff50a8ff;
        setBackgroundColor(data.light ? 0xfff4f6f8 : 0xff111213);
        setVerticalScrollBarEnabled(false);
        LinearLayout content = new LinearLayout(context);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(12), dp(16), dp(20));
        addView(content, new LayoutParams(-1, -2, Gravity.CENTER_HORIZONTAL));

        LinearLayout title = row(content);
        name = label("", 23, primary);
        clock = label("", 12, secondary);
        title.addView(name, flexible());
        title.addView(clock);
        LinearLayout status = row(content);
        note = label(data.english ? "Updating…" : "正在更新…", 13, secondary);
        status.addView(note, flexible());
        connection = label(data.english ? "View connection" : "查看连接", 14, accent);
        connection.setMinHeight(dp(44));
        connection.setOnClickListener(v -> dismiss.run());
        connection.setVisibility(INVISIBLE);
        status.addView(connection);

        picture = new ImageView(context) {
            @Override protected void onMeasure(int width, int height) {
                int w = MeasureSpec.getSize(width);
                setMeasuredDimension(w, Math.round(w * 0.41f));
            }
        };
        picture.setScaleType(ImageView.ScaleType.FIT_CENTER);
        picture.setVisibility(data.body.isEmpty() ? GONE : VISIBLE);
        content.addView(picture, -1, -2);

        LinearLayout charge = row(content);
        battery = label("", 48, primary);
        remaining = label("", 18, primary);
        charge.addView(battery, flexible());
        charge.addView(remaining);
        gauge = new View(context) {
            private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas canvas) {
                float pitch = getWidth() / 25f;
                for (int i = 0; i < 25; i++) {
                    float left = i * pitch;
                    float width = pitch - dp(2);
                    paint.setColor(data.light ? 0xffdbe1e8 : 0xff303338);
                    canvas.drawRoundRect(left, 0, left + width, getHeight(), dp(1), dp(1), paint);
                    if (Double.isNaN(snapshot.battery)) continue;
                    float fill = Math.min(1f, (float) snapshot.battery / 4 - i);
                    if (fill <= 0) continue;
                    paint.setColor(accent);
                    canvas.drawRoundRect(left, 0, left + width * fill, getHeight(), dp(1), dp(1), paint);
                }
            }
        };
        content.addView(gauge, -1, dp(7));

        LinearLayout facts = row(content);
        ((LinearLayout.LayoutParams) facts.getLayoutParams()).topMargin = dp(15);
        facts.setPadding(dp(13), dp(13), dp(13), dp(13));
        GradientDrawable card = new GradientDrawable();
        card.setCornerRadius(dp(18));
        card.setColor(data.light ? 0xffffffff : 0xff202124);
        facts.setBackground(card);
        mileage = fact(facts, data.english ? "Odometer" : "总里程");
        cabin = fact(facts, data.english ? "Cabin" : "车内温度");
        outside = fact(facts, data.english ? "Outside" : "车外温度");
        if (loading) {
            this.loading = true;
            battery.setText("—");
            mileage.setText("—");
            cabin.setText("—");
            outside.setText("—");
        } else update(data);
    }

    void update(DashboardPreview data) {
        snapshot = data;
        loading = false;
        Calendar synced = Calendar.getInstance();
        synced.setTimeInMillis(data.at);
        Calendar today = Calendar.getInstance();
        boolean yesterday = synced.get(Calendar.DAY_OF_YEAR) != today.get(Calendar.DAY_OF_YEAR)
            || synced.get(Calendar.YEAR) != today.get(Calendar.YEAR);
        String time = String.format(Locale.ROOT, "%02d:%02d", synced.get(Calendar.HOUR_OF_DAY), synced.get(Calendar.MINUTE));
        String when = (data.english ? "Last sync " : "上次同步 ") +
            (yesterday ? (data.english ? "yesterday " : "昨天 ") : "") + time;
        name.setText(data.name);
        clock.setText(when);
        battery.setText(Double.isNaN(data.battery) ? "—" : Math.round(data.battery) + "%");
        String unit = data.metric ? " km" : " mi";
        String degrees = data.metric ? " °C" : " °F";
        remaining.setText((data.english ? "Range  " : "剩余续航  ") + data.range + unit);
        mileage.setText(data.odometer + unit);
        cabin.setText(data.cabin + degrees);
        outside.setText(data.outside + degrees);
        gauge.invalidate();
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        super.onSizeChanged(w, h, oldW, oldH);
        int inset = Math.max(0, (w - dp(572)) / 2);
        setPadding(inset, 0, inset, 0);
    }

    void unavailable() {
        if (loading) { dismiss.run(); return; }
        note.setText(snapshot.english ? "Showing saved data" : "更新失败，显示上次数据");
        connection.setVisibility(VISIBLE);
    }

    // Only decode the chosen paint row. The numeric readings don't wait for it.
    void loadPoster() {
        if (snapshot.body.isEmpty()) return;
        new Thread(() -> {
            String asset = "Web/vehicle/" + snapshot.body + "-" + snapshot.group + ".webp";
            try (InputStream stream = getResources().getAssets().open(asset)) {
                BitmapRegionDecoder sheet = BitmapRegionDecoder.newInstance(stream, false);
                if (sheet == null) return;
                try {
                    int height = sheet.getHeight() / snapshot.count;
                    int top = height * snapshot.row;
                    Bitmap row = sheet.decodeRegion(new Rect(0, top, sheet.getWidth(), top + height), null);
                    post(() -> picture.setImageBitmap(row));
                } finally {
                    sheet.recycle();
                }
            } catch (IOException | IllegalArgumentException ignored) {
                post(() -> picture.setVisibility(GONE));
            }
        }, "dashboard-poster").start();
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
    private LinearLayout.LayoutParams flexible() {
        return new LinearLayout.LayoutParams(0, -2, 1);
    }
    private LinearLayout row(LinearLayout parent) {
        LinearLayout line = new LinearLayout(getContext());
        line.setGravity(Gravity.CENTER_VERTICAL);
        parent.addView(line, -1, -2);
        return line;
    }
    private TextView label(String text, int size, int color) {
        TextView item = new TextView(getContext());
        item.setTextColor(color);
        item.setTextSize(size);
        item.setSingleLine();
        item.setEllipsize(TextUtils.TruncateAt.END);
        item.setGravity(Gravity.CENTER_VERTICAL);
        item.setText(text);
        return item;
    }
    private TextView fact(LinearLayout facts, String caption) {
        LinearLayout column = new LinearLayout(getContext());
        column.setOrientation(LinearLayout.VERTICAL);
        column.addView(label(caption, 12, secondary));
        TextView number = label("", 17, primary);
        number.setAutoSizeTextTypeUniformWithConfiguration(11, 17, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        column.addView(number, -1, dp(27));
        facts.addView(column, flexible());
        return number;
    }
}
