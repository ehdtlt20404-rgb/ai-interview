package com.aiJob.ai_interview.dto;

public enum InterviewType {
    MIX("혼합(기술+인성)"),
    TECH("기술 면접"),
    PERSONA("인성 면접");

    private final String label;

    InterviewType(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
