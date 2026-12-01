package billingexpr_test

import (
	"math"
	"testing"

	"github.com/QuantumNous/new-api/pkg/billingexpr"
)

// On a CNY-billing site a coefficient is a yuan price per 1M tokens and
// QuotaPerUnit is the quota that represents one yuan, so the quota produced by
// a request equals the yuan amount that request costs. No exchange rate is
// applied anywhere: a dollar-authored price never leaks into yuan billing.
func TestQuotaFromExprOutput_YuanCoefficientsBillTheYuanAmount(t *testing.T) {
	const yuanQuotaPerUnit = 1_000_000 // one yuan

	// 1M prompt tokens at 36.5 yuan per 1M tokens costs 36.5 yuan.
	const exprOutput = 36.5 * 1_000_000
	if got := billingexpr.QuotaFromExprOutput(exprOutput, false, yuanQuotaPerUnit); math.Abs(got-36.5*yuanQuotaPerUnit) > 1e-6 {
		t.Errorf("token price quota = %v, want %v", got, 36.5*yuanQuotaPerUnit)
	}

	// A task unit price of 0.12 yuan bills 0.12 yuan.
	if got := billingexpr.QuotaFromExprOutput(0.12, true, yuanQuotaPerUnit); math.Abs(got-0.12*yuanQuotaPerUnit) > 1e-6 {
		t.Errorf("task price quota = %v, want %v", got, 0.12*yuanQuotaPerUnit)
	}
}

// The conversion stays currency-blind: the USD default keeps its original
// arithmetic so an upgraded deployment bills exactly as before.
func TestQuotaFromExprOutput_KeepsUsdArithmetic(t *testing.T) {
	const usdQuotaPerUnit = 500_000

	// exprOutput = 5000 (5 dollars per 1M tokens, 1000 tokens at the 1M scale)
	// quota = 5000 / 1M * 500K = 2500
	if got := billingexpr.QuotaFromExprOutput(5000, false, usdQuotaPerUnit); math.Abs(got-2500) > 1e-9 {
		t.Errorf("token price quota = %v, want 2500", got)
	}

	if got := billingexpr.QuotaFromExprOutput(4, true, usdQuotaPerUnit); math.Abs(got-2_000_000) > 1e-9 {
		t.Errorf("task price quota = %v, want 2000000", got)
	}
}
