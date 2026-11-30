package operation_setting

import (
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// 额度展示类型
const (
	QuotaDisplayTypeUSD    = "USD"
	QuotaDisplayTypeCNY    = "CNY"
	QuotaDisplayTypeTokens = "TOKENS"
	QuotaDisplayTypeCustom = "CUSTOM"
)

type GeneralSetting struct {
	DocsLink            string `json:"docs_link"`
	PingIntervalEnabled bool   `json:"ping_interval_enabled"`
	PingIntervalSeconds int    `json:"ping_interval_seconds"`
	// 当前站点额度展示类型：USD / CNY / TOKENS
	QuotaDisplayType string `json:"quota_display_type"`
	// 自定义货币符号，用于 CUSTOM 展示类型
	CustomCurrencySymbol string `json:"custom_currency_symbol"`
	// 自定义货币与美元汇率（1 USD = X Custom）
	CustomCurrencyExchangeRate float64 `json:"custom_currency_exchange_rate"`
}

// 默认配置
var generalSetting = GeneralSetting{
	DocsLink:                   "https://docs.newapi.pro",
	PingIntervalEnabled:        false,
	PingIntervalSeconds:        60,
	QuotaDisplayType:           QuotaDisplayTypeUSD,
	CustomCurrencySymbol:       "¤",
	CustomCurrencyExchangeRate: 1.0,
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("general_setting", &generalSetting)
}

func GetGeneralSetting() *GeneralSetting {
	return &generalSetting
}

// IsCurrencyDisplay 是否以货币形式展示（美元或人民币）
func IsCurrencyDisplay() bool {
	return GetQuotaDisplayType() != QuotaDisplayTypeTokens
}

// 计价货币
const (
	BillingCurrencyUSD = "USD"
	BillingCurrencyCNY = "CNY"
)

// billingCurrency 是部署级计价货币，由环境变量 BILLING_CURRENCY 在启动时设置，
// 运行中不可切换：内置美元默认价格只在启动时决定是否加载。
var billingCurrency = BillingCurrencyUSD

// SetBillingCurrency 在启动时设置计价货币，未知值按 USD 处理。
func SetBillingCurrency(currency string) {
	if strings.EqualFold(strings.TrimSpace(currency), BillingCurrencyCNY) {
		billingCurrency = BillingCurrencyCNY
		return
	}
	billingCurrency = BillingCurrencyUSD
}

// IsCNYBilling 是否以人民币计价。此时 1 元 = QuotaPerUnit 额度，所有价格直接按人民币填写，
// 不经过请求时的汇率换算。内置模型倍率与表达式价格不由美元表加载，管理员需用人民币配价；
// 内置工具调用与音频价格是厂商公布的美元价，读取时按 BuiltinUSDPricesToCNY 一次换算。
func IsCNYBilling() bool {
	return billingCurrency == BillingCurrencyCNY
}

// GetBillingCurrencyCode 返回支付网关使用的币种代码
func GetBillingCurrencyCode() string {
	if IsCNYBilling() {
		return BillingCurrencyCNY
	}
	return BillingCurrencyUSD
}

// GetEffectiveUSDExchangeRate 人民币计价时恒为 1，不使用汇率
func GetEffectiveUSDExchangeRate() float64 {
	if IsCNYBilling() {
		return 1
	}
	return USDExchangeRate
}

// IsCNYDisplay 是否以人民币展示
func IsCNYDisplay() bool {
	return GetQuotaDisplayType() == QuotaDisplayTypeCNY
}

// GetQuotaDisplayType 返回额度展示类型
func GetQuotaDisplayType() string {
	if IsCNYBilling() && generalSetting.QuotaDisplayType != QuotaDisplayTypeTokens {
		return QuotaDisplayTypeCNY
	}
	return generalSetting.QuotaDisplayType
}

// GetCurrencySymbol 返回当前展示类型对应符号
func GetCurrencySymbol() string {
	switch GetQuotaDisplayType() {
	case QuotaDisplayTypeUSD:
		return "$"
	case QuotaDisplayTypeCNY:
		return "¥"
	case QuotaDisplayTypeCustom:
		if generalSetting.CustomCurrencySymbol != "" {
			return generalSetting.CustomCurrencySymbol
		}
		return "¤"
	default:
		return ""
	}
}

// GetUsdToCurrencyRate 返回 1 USD = X <currency> 的 X（TOKENS 不适用）
func GetUsdToCurrencyRate(usdToCny float64) float64 {
	if IsCNYBilling() {
		return 1
	}
	switch GetQuotaDisplayType() {
	case QuotaDisplayTypeUSD:
		return 1
	case QuotaDisplayTypeCNY:
		return usdToCny
	case QuotaDisplayTypeCustom:
		if generalSetting.CustomCurrencyExchangeRate > 0 {
			return generalSetting.CustomCurrencyExchangeRate
		}
		return 1
	default:
		return 1
	}
}
