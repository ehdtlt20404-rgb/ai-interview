package com.aiJob.ai_interview.dto;

public enum Level {
    NORMAL("일반"),
    STRICT("엄격"),
    PRESSURE("압박");

    private final String label;

    Level(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
