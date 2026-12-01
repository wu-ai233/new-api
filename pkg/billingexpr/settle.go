package billingexpr

import (
	"fmt"

	"github.com/QuantumNous/new-api/common"
)

// QuotaFromExprOutput converts raw expression output into quota. taskUsage
// selects the task-usage contract, where the output is a price per declared
// unit rather than a per-million-token price; quotaPerUnit is passed in
// because a frozen snapshot may carry a different value than the live
// setting. This is the single conversion used by every billing path, so a
// change here applies to pre-consume, retries, task reservation and settle
// alike.
//
// The coefficients are read in the site billing currency and the quota is a
// scaled amount of that same currency, so no exchange rate is applied here on
// any site: on a CNY site the output is yuan and quotaPerUnit is the quota
// that represents one yuan. Keeping the conversion currency-blind means a
// site never mixes a dollar-authored price into yuan billing.
func QuotaFromExprOutput(exprOutput float64, taskUsage bool, quotaPerUnit float64) float64 {
	if taskUsage {
		return exprOutput * quotaPerUnit
	}
	// v1 token expressions: coefficients are prices per 1M tokens.
	return exprOutput / 1_000_000 * quotaPerUnit
}

// quotaConversion applies QuotaFromExprOutput to a frozen snapshot.
func quotaConversion(exprOutput float64, snap *BillingSnapshot) float64 {
	return QuotaFromExprOutput(exprOutput, snap.TaskUsageBilling, snap.QuotaPerUnit)
}

// ComputeTieredQuota runs the Expr from a frozen BillingSnapshot against
// actual token counts and returns the settlement result.
func ComputeTieredQuota(snap *BillingSnapshot, params TokenParams) (TieredResult, error) {
	return ComputeTieredQuotaWithRequest(snap, params, RequestInput{})
}

func ComputeTieredQuotaWithRequest(snap *BillingSnapshot, params TokenParams, request RequestInput) (TieredResult, error) {
	if snap.TaskUsageBilling && UsesFixedPricingByHash(snap.ExprString, snap.ExprHash) {
		return TieredResult{}, fmt.Errorf("fixed pricing is not supported for task usage expressions")
	}
	cost, trace, err := RunExprByHashWithRequest(snap.ExprString, snap.ExprHash, params, request)
	if err != nil {
		return TieredResult{}, err
	}

	quotaBeforeGroup := quotaConversion(cost, snap)
	afterGroup, clamp := common.QuotaRoundChecked(quotaBeforeGroup * snap.GroupRatio)
	crossed := trace.MatchedTier != snap.EstimatedTier

	result := TieredResult{
		ImageCount:             trace.ImageCount,
		BillingUnit:            trace.BillingUnit,
		FixedPrice:             trace.FixedPrice,
		ActualQuotaBeforeGroup: quotaBeforeGroup,
		ActualQuotaAfterGroup:  afterGroup,
		MatchedTier:            trace.MatchedTier,
		RequestRules:           trace.RequestRules,
		CrossedTier:            crossed,
		Clamp:                  clamp,
	}
	if trace.BillingUnit == BillingUnitToken && UsedVarsByHash(snap.ExprString, snap.ExprHash)["img_cr"] {
		result.BillingTokens = &params
	}
	return result, nil
}
