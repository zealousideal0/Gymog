package com.gymog.app;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;

import gymog.Gymog;

public final class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Gymog.touch();

        TextView message = new TextView(this);
        message.setText("Gymog Go library loaded.");
        message.setTextSize(20);
        message.setGravity(android.view.Gravity.CENTER);
        setContentView(message);
    }
}
