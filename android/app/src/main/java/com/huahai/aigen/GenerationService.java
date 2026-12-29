package com.huahai.aigen;

import android.app.*;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

public class GenerationService extends Service {
    private static final String CHANNEL = "huahai_queue";
    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "生图队列", NotificationManager.IMPORTANCE_LOW));
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent launch = PendingIntent.getActivity(this, 0, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification note = new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle("花海 AI · 正在生成")
            .setContentText("点击返回工作室查看任务进度")
            .setContentIntent(launch).setOngoing(true).setOnlyAlertOnce(true)
            .setSmallIcon(android.R.drawable.ic_menu_gallery).build();
        startForeground(101009, note);
        return START_NOT_STICKY;
    }

    @Override public void onTimeout(int startId, int fgsType) { stopSelf(); }
}
