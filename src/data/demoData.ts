import { DecodedReport } from "../types";

export const DEMO_PRESCRIPTION: DecodedReport = {
  documentType: "prescription",
  title: "Allergy & Blood Pressure Prescription",
  date: "2026-07-01",
  patientName: "Jane Miller",
  medicines: [
    {
      name: "Amoxicillin 500mg",
      purpose: "An antibiotic used to treat bacterial infections, such as respiratory tract or ear infections.",
      purposeSimplified: "A special shield helper that fights off the bad microscopic bugs causing your ear or throat ache.",
      dosage: "500mg capsule, three times a day",
      dosageSimplified: "Take one capsule with breakfast, one with lunch, and one with dinner.",
      timing: "Take every 8 hours with or without food. Complete the full 7-day course.",
      timingSimplified: "Take this for the whole 7 days, even if you feel completely better, so the bad bugs don't return!",
      status: "green",
      additionalNotes: "Finishing the entire bottle is crucial to prevent antibiotic resistance."
    },
    {
      name: "Lisinopril 10mg",
      purpose: "An ACE inhibitor used to lower high blood pressure and protect kidney function.",
      purposeSimplified: "A tiny relaxing helper that tells your heart's water tubes to relax, so blood can slide through easily.",
      dosage: "10mg tablet, once daily",
      dosageSimplified: "Take one tablet every morning.",
      timing: "Take at the same time every morning on an empty stomach.",
      timingSimplified: "Take this right when you wake up before eating breakfast.",
      status: "yellow",
      additionalNotes: "May cause a mild dry cough or slight dizziness when standing up quickly."
    },
    {
      name: "Cetirizine 10mg",
      purpose: "A non-drowsy antihistamine used to relieve seasonal allergy symptoms.",
      purposeSimplified: "A magic umbrella that shields your nose and eyes from dusty flower pollen so you stop sneezing.",
      dosage: "10mg tablet, once daily at bedtime",
      dosageSimplified: "Take one tablet right before you go to sleep.",
      timing: "Take 1 tablet in the evening. Avoid driving if drowsiness occurs.",
      timingSimplified: "Take this right before bedtime because it might make you cozy and sleepy.",
      status: "green",
      additionalNotes: "Well-tolerated antihistamine, but best taken at night to minimize daytime sleepiness."
    }
  ],
  risksAndInteractions: [
    "No severe drug-to-drug interactions are found between Amoxicillin, Lisinopril, and Cetirizine.",
    "Lisinopril can sometimes increase potassium levels in your blood. Avoid heavy potassium supplements unless prescribed by your doctor."
  ],
  risksAndInteractionsSimplified: [
    "These medicines are safe to take together!",
    "Try not to eat too many giant bananas or take vitamin pills with Lisinopril without asking your doctor first."
  ],
  generalSummary: "This prescription contains standard medications for treating a bacterial infection (Amoxicillin), managing blood pressure (Lisinopril), and preventing seasonal allergies (Cetirizine). All three are well-suited to work together, but Lisinopril requires consistent daily monitoring of your blood pressure.",
  generalSummarySimplified: "This is a prescription list designed to heal a bacterial infection, keep your blood pumping smoothly, and stop you from sneezing. They are safe to take together, and following the exact timings will get you feeling energetic in no time!"
};

export const DEMO_LAB_REPORT: DecodedReport = {
  documentType: "lab_report",
  title: "Complete Blood Count & Lipids Panel",
  date: "2026-06-28",
  patientName: "Robert Vance",
  labTests: [
    {
      name: "Hemoglobin (Hb)",
      value: "11.4",
      unit: "g/dL",
      normalRange: "13.5 - 17.5",
      status: "yellow",
      explanation: "Hemoglobin is the iron-rich protein in red blood cells that carries oxygen from the lungs to the rest of the body. A slightly low level suggests mild anemia, which can cause fatigue.",
      explanationSimplified: "This measures your body's oxygen delivery trucks. Your trucks are slightly low right now, which is why you might feel a little tired or sleepy during playtime."
    },
    {
      name: "Total Cholesterol",
      value: "245",
      unit: "mg/dL",
      normalRange: "100 - 200",
      status: "red",
      explanation: "Total cholesterol is the total amount of cholesterol in your blood. Levels above 200 mg/dL are considered high and increase the risk of plaque buildup in the arteries. Dietary modifications are highly recommended.",
      explanationSimplified: "This measures the sticky butter-like fats swimming in your body. Your level is high, meaning we should eat more crunchy green vegetables and play outside more to keep our tubes squeaky clean!"
    },
    {
      name: "TSH (Thyroid Stimulating Hormone)",
      value: "2.1",
      unit: "uIU/mL",
      normalRange: "0.4 - 4.5",
      status: "green",
      explanation: "TSH controls your thyroid gland, which regulates your body's energy levels and metabolism. Your level is perfectly normal, indicating a healthy thyroid function.",
      explanationSimplified: "This is the chief manager that tells your body's engine how fast to burn fuel. Your manager is doing an excellent, peaceful job!"
    },
    {
      name: "Ferritin (Iron Stores)",
      value: "18",
      unit: "ng/mL",
      normalRange: "30 - 300",
      status: "red",
      explanation: "Ferritin measures the amount of stored iron in your body. A level of 18 ng/mL indicates iron deficiency. This confirms iron deficiency anemia as the primary reason for low hemoglobin levels.",
      explanationSimplified: "This measures the savings bank where your body stores iron bricks to build oxygen trucks. Your bank is almost empty, so we should eat more iron-rich foods like spinach and beans!"
    }
  ],
  risksAndInteractions: [
    "High total cholesterol coupled with low iron-store anemia requires careful clinical coordination.",
    "Iron supplements can occasionally cause mild stomach sensitivity. Consult your physician on how to start low-dose oral iron."
  ],
  risksAndInteractionsSimplified: [
    "Your sticky cholesterol fats are high, while your iron bank is low. These two need to be balanced with healthy foods and gentle exercises.",
    "If your tummy feels a little heavy from iron-rich foods, try eating them with an orange or orange juice, which helps the body absorb iron easily!"
  ],
  generalSummary: "Robert's blood panel reveals two primary findings: moderate iron deficiency anemia (indicated by low Hemoglobin and low Ferritin stores) and elevated Total Cholesterol. TSH (thyroid) is completely normal. Focus on iron-rich foods and lifestyle changes to lower lipid counts, under medical guidance.",
  generalSummarySimplified: "Robert's blood report card shows that his body's energy engine is healthy, but he needs to boost his iron levels (to make more oxygen trucks) and eat less sticky fatty foods to keep his blood tubes clear. Eating nutritious meals will help him feel robust!"
};
