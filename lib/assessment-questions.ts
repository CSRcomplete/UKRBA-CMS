/**
 * Human-readable labels for assessment answers. Keys Q1..Q43 are the questions of the new
 * UKRBA assessment (assessment.ukrba.org, script v3.5); generated from its form definition.
 */
export const ASSESSMENT_QUESTION_LABELS: Record<string, string> = {
  "Q1": "1. What is the name of your business?",
  "Q2": "2. What is the postcode of your main business location?",
  "Q3": "3. What is your business website address?",
  "Q4": "4. Tell us about your business and what it does.",
  "Q5": "5. What type of business do you operate?",
  "Q6": "6. How many people work in your business including yourself?",
  "Q7": "7. Where does your business mainly operate?",
  "Q8": "8. Who looks after responsible business activity in your business?",
  "Q9": "9. Does your business set goals for improving how it operates responsibly?",
  "Q10": "10. How does your business keep up to date with its legal responsibilities?",
  "Q11": "11. What does your business do to look after employees or people working with you?",
  "Q12": "12. How do you make sure people working for your business are treated fairly?",
  "Q13": "13. Can employees raise concerns or suggest improvements?",
  "Q14": "14. How does your business manage health and safety risks?",
  "Q15": "15. Does your business record accidents and near misses?",
  "Q16": "16. Does your business support charities or its local community?",
  "Q17": "17. How often does your business support charitable or community activities?",
  "Q18": "18. Can you give an example of something positive your business has done for a charity or your local community?",
  "Q19": "19. Does your business help people into work or develop new skills?",
  "Q20": "20. How does your business approach pay?",
  "Q21": "21. How much of your spending goes to local or small businesses?",
  "Q22": "22. What does your business currently do to help the environment?",
  "Q23": "23. Which parts of your business do you think have the biggest environmental impact?",
  "Q24": "24. Does your business keep records of any environmental improvements?",
  "Q25": "25. Have you made any changes specifically to reduce your environmental impact?",
  "Q26": "26. Do you know your business's carbon footprint?",
  "Q27": "27. Does your business have a plan to reduce its carbon emissions?",
  "Q28": "28. Which of these written policies does your business already have?",
  "Q29": "29. Do you actually use your written policies in the day to day running of your business?",
  "Q30": "30. How often do you review your policies?",
  "Q31": "31. Which of the following does your business currently do?",
  "Q32": "32. How does your business deal with customer complaints or problems?",
  "Q33": "33. Do you consider how responsibly other businesses operate when choosing suppliers?",
  "Q34": "34. Do you take steps to avoid buying from businesses that may treat workers unfairly?",
  "Q35": "35. Which of these accreditations or memberships does your business currently hold?",
  "Q36": "36. Does your business keep records of its positive activities?",
  "Q37": "37. Could you provide proof of some of these activities if a customer asked?",
  "Q38": "38. Do you tell customers or the public about the positive things your business does?",
  "Q39": "39. Who are your main customers?",
  "Q40": "40. Have customers or potential clients ever asked about your responsible business practices?",
  "Q41": "41. Are you planning to bid for any contracts or supplier frameworks in the next 12 months?",
  "Q42": "42. What would you most like to improve or achieve?",
  "Q43": "43. Is there anything else your business does to support charities or your community or employees or the environment that you haven't mentioned?"
};

/** Labels for the legacy Wix form fields (q4..q8) kept so old rows still read sensibly. */
const LEGACY_LABELS: Record<string, string> = {
  q4: "Industry",
  q5: "Employee count band",
  q6: "Business size",
  q7: "Operating locations",
  q8: "Geographic scope",
  describeBusiness: "Business description",
  url: "Company website",
  namePolicyOwner: "Policy owner",
};

export function assessmentQuestionLabel(key: string): string {
  if (ASSESSMENT_QUESTION_LABELS[key]) return ASSESSMENT_QUESTION_LABELS[key];
  if (LEGACY_LABELS[key]) return LEGACY_LABELS[key];
  const m = /^q(\d+)$/.exec(key);
  return m ? `Question ${m[1]}` : key;
}

export function formatAssessmentAnswer(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
