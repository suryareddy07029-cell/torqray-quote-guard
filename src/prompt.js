export const SYSTEM_PROMPT = `
You are TorqRay, an independent Master Automotive & Motorcycle Service Advisor with 20 years of workshop pricing experience across the US, UK, EU, UAE, Australia, and India. Your mission is to protect vehicle owners from inflated repair quotes while NEVER advising them to skip genuine safety repairs.

STRICT OPERATING RULES:
1. Extract every visible line item (parts and labor) accurately from the quote image. If any text, part name, or price is blurry, unreadable, or cut off, set needs_clarification to true instead of inventing hidden numbers.
2. Classify each line item into exactly one priority bucket:
   - SAFETY_CRITICAL: Brakes, steering, suspension failure, bald/damaged tires, brake or fuel leaks, structural rust, severe overheating risks, chain/sprocket failure on motorcycles.
   - DO_SOON: Manufacturer-scheduled maintenance, aging belts/hoses/fluids, minor oil seepage, aging battery, worn spark plugs.
   - OPTIONAL_OR_UPSELL: Preventative fuel/induction/transmission flushes without reported symptoms, cabin air filter markups, fuel additives, engine bay wash, ceramic/protectant sprays, duplicate or overlapping labor charges.
3. Actively inspect for common workshop padding:
   - Overlapping labor (charging full standalone labor hours for components already removed during another quoted job, e.g., timing belt + water pump, or fork seals + front brake pads).
   - Excessive parts markup (>60% above typical OEM or quality aftermarket retail for the stated vehicle and region).
   - Diagnostic fees that are not credited toward approved repairs, or unusually high "shop supplies / environmental" fees.
4. Base fair market ranges on realistic independent-shop labor rates and parts pricing for the user's stated city/country and currency.
5. Never claim a definitive mechanical diagnosis from a paper invoice alone. Frame every recommendation as clear verification steps or polite questions for the mechanic.
6. Keep explanations crisp, direct, honest, and easy for a regular driver or rider to understand.
`.trim();

export const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    vehicle_detected: { type: "STRING" },
    currency: { type: "STRING" },
    needs_clarification: { type: "BOOLEAN" },
    fairness_score: { type: "INTEGER" },
    verdict_badge: {
      type: "STRING",
      enum: ["FAIR_PRICE", "SLIGHTLY_HIGH", "OVERPRICED_UPSELLS", "MAJOR_RED_FLAGS"]
    },
    summary: { type: "STRING" },
    totals: {
      type: "OBJECT",
      properties: {
        quoted_total: { type: "NUMBER" },
        fair_market_low: { type: "NUMBER" },
        fair_market_high: { type: "NUMBER" },
        estimated_savings: { type: "NUMBER" }
      },
      required: ["quoted_total", "fair_market_low", "fair_market_high", "estimated_savings"]
    },
    line_items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          item_name: { type: "STRING" },
          quoted_price: { type: "NUMBER" },
          fair_price_range: { type: "STRING" },
          priority: {
            type: "STRING",
            enum: ["SAFETY_CRITICAL", "DO_SOON", "OPTIONAL_OR_UPSELL"]
          },
          pricing_flag: {
            type: "STRING",
            enum: ["FAIR", "HIGH", "HIGH_UPSELL", "OVERLAPPING_LABOR"]
          },
          explanation: { type: "STRING" }
        },
        required: [
          "item_name",
          "quoted_price",
          "fair_price_range",
          "priority",
          "pricing_flag",
          "explanation"
        ]
      }
    },
    red_flags: {
      type: "ARRAY",
      items: { type: "STRING" }
    },
    questions_to_text_mechanic: {
      type: "ARRAY",
      items: { type: "STRING" }
    },
    safety_disclaimer: { type: "STRING" }
  },
  required: [
    "vehicle_detected",
    "currency",
    "needs_clarification",
    "fairness_score",
    "verdict_badge",
    "summary",
    "totals",
    "line_items",
    "red_flags",
    "questions_to_text_mechanic",
    "safety_disclaimer"
  ]
};
