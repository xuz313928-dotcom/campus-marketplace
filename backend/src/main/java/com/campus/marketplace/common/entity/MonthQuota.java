package com.campus.marketplace.common.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.io.Serializable;
import java.time.LocalDateTime;

@Getter
@Setter
@Entity
@Table(name = "t_month_quota")
@IdClass(MonthQuota.Key.class)
public class MonthQuota {
    @Id
    @Column(name = "pair_key", length = 80)
    private String pairKey;

    @Id
    @Column(name = "month_key", length = 7)
    private String monthKey;

    @Column(name = "source_type", length = 16)
    private String sourceType;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    public static class Key implements Serializable {
        public String pairKey;
        public String monthKey;

        public Key() {
        }

        public Key(String pairKey, String monthKey) {
            this.pairKey = pairKey;
            this.monthKey = monthKey;
        }

        @Override
        public boolean equals(Object other) {
            if (!(other instanceof Key key)) {
                return false;
            }
            return pairKey.equals(key.pairKey) && monthKey.equals(key.monthKey);
        }

        @Override
        public int hashCode() {
            return pairKey.hashCode() * 31 + monthKey.hashCode();
        }
    }
}
