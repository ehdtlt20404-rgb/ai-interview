package com.aiJob.ai_interview.dto;

public enum Career {
    NEW("신입"),
    Y1_3("1~3년차"),
    Y3_5("3~5년차"),
    Y5_10("5~10년차"),
    Y10_PLUS("10년차 이상");

    private final String label;

    Career(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
