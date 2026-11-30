package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateOptionValueRejectsInvalidMaxTokenAutoGroups(t *testing.T) {
	for _, value := range []string{"", "0", "-1", "1.5", "invalid"} {
		t.Run(value, func(t *testing.T) {
			assert.Error(t, validateOptionValue("MaxTokenAutoGroups", value))
		})
	}
	require.NoError(t, validateOptionValue("MaxTokenAutoGroups", "999999"))
}

func TestValidateOptionValueRejectsSystemTaskRetentionBelowOneDay(t *testing.T) {
	for _, value := range []string{"", "0", "-1", "1.5", "invalid"} {
		t.Run(value, func(t *testing.T) {
			assert.Error(t, validateOptionValue("system_task_setting.retention_days", value))
		})
	}
	require.NoError(t, validateOptionValue("system_task_setting.retention_days", "1"))
	require.NoError(t, validateOptionValue("system_task_setting.retention_days", "30"))
}

func TestValidateOptionValueRejectsQuotaPerUnitBelowOne(t *testing.T) {
	for _, value := range []string{"", "0", "0.5", "-1", "NaN", "+Inf", "invalid"} {
		t.Run(value, func(t *testing.T) {
			assert.Error(t, validateOptionValue("QuotaPerUnit", value))
		})
	}
	require.NoError(t, validateOptionValue("QuotaPerUnit", "1"))
	require.NoError(t, validateOptionValue("QuotaPerUnit", "1000000"))
}

// A CNY-billing deployment defaults to a round 1 CNY = 1,000,000 quota so the
// stored quota and a displayed yuan amount stay whole-number related.
func TestInitOptionMapDefaultsQuotaPerUnitForCNYBilling(t *testing.T) {
	previousCurrency := operation_setting.GetBillingCurrencyCode()
	t.Cleanup(func() { operation_setting.SetBillingCurrency(previousCurrency) })

	operation_setting.SetBillingCurrency("CNY")
	common.QuotaPerUnit = 500000
	InitOptionMap()
	assert.Equal(t, "1000000", common.OptionMap["QuotaPerUnit"])

	operation_setting.SetBillingCurrency("USD")
	common.QuotaPerUnit = 500000
	InitOptionMap()
	assert.Equal(t, "500000", common.OptionMap["QuotaPerUnit"])
}

// An invalid QuotaPerUnit must not reach the runtime divisor or OptionMap,
// because a zero divisor breaks every amount-to-quota conversion.
func TestUpdateOptionMapKeepsQuotaPerUnitWhenValueIsInvalid(t *testing.T) {
	previousUnit := common.QuotaPerUnit
	t.Cleanup(func() { common.QuotaPerUnit = previousUnit })

	previousOptions := common.OptionMap
	common.OptionMap = map[string]string{}
	t.Cleanup(func() { common.OptionMap = previousOptions })

	require.NoError(t, updateOptionMap("QuotaPerUnit", "1000000"))
	require.Equal(t, float64(1000000), common.QuotaPerUnit)

	require.Error(t, updateOptionMap("QuotaPerUnit", "0"))
	assert.Equal(t, float64(1000000), common.QuotaPerUnit)

	common.OptionMapRWMutex.RLock()
	stored := common.OptionMap["QuotaPerUnit"]
	common.OptionMapRWMutex.RUnlock()
	assert.Equal(t, "1000000", stored)
}
