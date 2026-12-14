"""Reference lists used by the synthetic data generator.

Molecule names are real generic drug names (public, non-proprietary). Everything else - SKU codes, CMOs,
prices, volumes, contracts - is synthetic and does NOT describe any real company's portfolio.
CMO names are deliberately generic ("CMO Alpha") so they cannot be mistaken for real vendors.
"""

# (molecule, dosage_form, therapeutic_area, strengths, site_type, segment)
MOLECULES = [
    ("Atorvastatin Calcium", "Tablet", "Cardiovascular", ["10 mg", "20 mg", "40 mg", "80 mg"], "OSD", "Rx"),
    ("Amlodipine Besylate", "Tablet", "Cardiovascular", ["2.5 mg", "5 mg", "10 mg"], "OSD", "Rx"),
    ("Chlorthalidone", "Tablet", "Cardiovascular", ["25 mg", "50 mg"], "OSD", "Rx"),
    ("Metoprolol Succinate ER", "Tablet", "Cardiovascular", ["25 mg", "50 mg", "100 mg", "200 mg"], "OSD", "Rx"),
    ("Losartan Potassium", "Tablet", "Cardiovascular", ["25 mg", "50 mg", "100 mg"], "OSD", "Rx"),
    ("Carvedilol", "Tablet", "Cardiovascular", ["3.125 mg", "6.25 mg", "12.5 mg", "25 mg"], "OSD", "Rx"),
    ("Hydralazine HCl", "Tablet", "Cardiovascular", ["25 mg", "50 mg", "100 mg"], "OSD", "Rx"),
    ("Metformin HCl ER", "Tablet", "Metabolic", ["500 mg", "750 mg"], "OSD", "Rx"),
    ("Glipizide", "Tablet", "Metabolic", ["5 mg", "10 mg"], "OSD", "Rx"),
    ("Pioglitazone", "Tablet", "Metabolic", ["15 mg", "30 mg", "45 mg"], "OSD", "Rx"),
    ("Levothyroxine Sodium", "Tablet", "Metabolic", ["25 mcg", "50 mcg", "75 mcg", "100 mcg"], "OSD", "Rx"),
    ("Sertraline HCl", "Tablet", "CNS", ["25 mg", "50 mg", "100 mg"], "OSD", "Rx"),
    ("Escitalopram", "Tablet", "CNS", ["5 mg", "10 mg", "20 mg"], "OSD", "Rx"),
    ("Bupropion HCl XL", "Tablet", "CNS", ["150 mg", "300 mg"], "OSD", "Rx"),
    ("Lamotrigine", "Tablet", "CNS", ["25 mg", "100 mg", "200 mg"], "OSD", "Rx"),
    ("Gabapentin", "Capsule", "CNS", ["100 mg", "300 mg", "400 mg"], "OSD", "Rx"),
    ("Trazodone HCl", "Tablet", "CNS", ["50 mg", "100 mg", "150 mg"], "OSD", "Rx"),
    ("Hydroxyzine HCl", "Tablet", "CNS", ["10 mg", "25 mg", "50 mg"], "OSD", "Rx"),
    ("Omeprazole DR", "Capsule", "Gastrointestinal", ["20 mg", "40 mg"], "OSD", "Rx"),
    ("Pantoprazole Sodium DR", "Tablet", "Gastrointestinal", ["20 mg", "40 mg"], "OSD", "Rx"),
    ("Famotidine", "Tablet", "Gastrointestinal", ["10 mg", "20 mg", "40 mg"], "OSD", "OTC"),
    ("Ondansetron ODT", "Tablet", "Gastrointestinal", ["4 mg", "8 mg"], "OSD", "Rx"),
    ("Dicyclomine HCl", "Capsule", "Gastrointestinal", ["10 mg", "20 mg"], "OSD", "Rx"),
    ("Tamsulosin HCl", "Capsule", "Urology", ["0.4 mg"], "OSD", "Rx"),
    ("Oxybutynin Chloride ER", "Tablet", "Urology", ["5 mg", "10 mg", "15 mg"], "OSD", "Rx"),
    ("Finasteride", "Tablet", "Urology", ["1 mg", "5 mg"], "OSD", "Rx"),
    ("Cetirizine HCl", "Tablet", "Allergy", ["5 mg", "10 mg"], "OSD", "OTC"),
    ("Loratadine", "Tablet", "Allergy", ["10 mg"], "OSD", "OTC"),
    ("Fexofenadine HCl", "Tablet", "Allergy", ["60 mg", "180 mg"], "OSD", "OTC"),
    ("Montelukast Sodium", "Tablet", "Respiratory", ["4 mg", "5 mg", "10 mg"], "OSD", "Rx"),
    ("Amoxicillin", "Capsule", "Anti-infective", ["250 mg", "500 mg"], "OSD", "Rx"),
    ("Azithromycin", "Tablet", "Anti-infective", ["250 mg", "500 mg"], "OSD", "Rx"),
    ("Doxycycline Hyclate", "Capsule", "Anti-infective", ["50 mg", "100 mg"], "OSD", "Rx"),
    ("Nitrofurantoin Monohydrate", "Capsule", "Anti-infective", ["100 mg"], "OSD", "Rx"),
    ("Oseltamivir Phosphate", "Capsule", "Anti-infective", ["30 mg", "45 mg", "75 mg"], "OSD", "Rx"),
    ("Meloxicam", "Tablet", "Pain", ["7.5 mg", "15 mg"], "OSD", "Rx"),
    ("Cyclobenzaprine HCl", "Tablet", "Pain", ["5 mg", "10 mg"], "OSD", "Rx"),
    ("Naproxen Sodium", "Tablet", "Pain", ["220 mg", "550 mg"], "OSD", "OTC"),
    ("Methocarbamol", "Tablet", "Pain", ["500 mg", "750 mg"], "OSD", "Rx"),
    ("Temozolomide", "Capsule", "Oncology", ["5 mg", "20 mg", "100 mg", "140 mg"], "OSD", "Specialty"),
    ("Anastrozole", "Tablet", "Oncology", ["1 mg"], "OSD", "Rx"),
    ("Letrozole", "Tablet", "Oncology", ["2.5 mg"], "OSD", "Rx"),
    ("Prednisone", "Tablet", "Immunology", ["5 mg", "10 mg", "20 mg"], "OSD", "Rx"),
    ("Hydroxychloroquine Sulfate", "Tablet", "Immunology", ["200 mg"], "OSD", "Rx"),
    ("Albuterol Sulfate", "Oral solution", "Respiratory", ["2 mg/5 mL"], "Liquid", "Rx"),
    ("Cetirizine HCl Syrup", "Oral solution", "Allergy", ["5 mg/5 mL"], "Liquid", "OTC"),
    ("Triamcinolone Acetonide", "Cream", "Dermatology", ["0.025%", "0.1%", "0.5%"], "Liquid", "Rx"),
    ("Clobetasol Propionate", "Ointment", "Dermatology", ["0.05%"], "Liquid", "Rx"),
    ("Mupirocin", "Ointment", "Dermatology", ["2%"], "Liquid", "Rx"),
    ("Timolol Maleate", "Ophthalmic solution", "Ophthalmology", ["0.25%", "0.5%"], "Sterile", "Specialty"),
    ("Latanoprost", "Ophthalmic solution", "Ophthalmology", ["0.005%"], "Sterile", "Specialty"),
    ("Edetate Calcium Disodium", "Injection", "Hospital", ["1 g/5 mL"], "Sterile", "Specialty"),
    ("Ketorolac Tromethamine", "Injection", "Hospital", ["15 mg/mL", "30 mg/mL"], "Sterile", "Specialty"),
    ("Ondansetron", "Injection", "Hospital", ["2 mg/mL"], "Sterile", "Specialty"),
    ("Heparin Sodium", "Injection", "Hospital", ["5,000 U/mL"], "Sterile", "Specialty"),
    ("Dexamethasone Sodium Phosphate", "Injection", "Hospital", ["4 mg/mL", "10 mg/mL"], "Sterile", "Specialty"),
]

GREEK = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta", "Iota", "Kappa",
         "Lambda", "Mu", "Nu", "Xi", "Omicron", "Pi", "Rho", "Sigma"]

# (city, country, weight)
CMO_LOCATIONS = [
    ("Hyderabad", "India"), ("Ahmedabad", "India"), ("Baddi", "India"), ("Goa", "India"),
    ("Visakhapatnam", "India"), ("Pune", "India"), ("Bengaluru", "India"), ("Zhejiang", "China"),
    ("Barcelona", "Spain"), ("Milan", "Italy"), ("Toronto", "Canada"), ("Piscataway", "USA"),
    ("Columbus", "USA"), ("Durham", "USA"),
]

API_COUNTRIES = ["India", "India", "India", "China", "China", "Italy", "Spain", "USA", "Germany"]

SEASONALITY = {  # (amplitude, peak week of year)
    "Allergy": (0.35, 18),
    "Respiratory": (0.25, 3),
    "Anti-infective": (0.3, 4),
}

QUALITY_EVENT_TEXT = {
    "Deviation": ["Temperature excursion in finished-goods warehouse", "Line clearance documentation gap",
                  "Equipment calibration overdue on compression machine", "Environmental monitoring alert in Grade C area",
                  "Batch record entry corrected without second-person verification"],
    "Complaint": ["Market complaint: broken tablets in bottle", "Market complaint: missing label insert",
                  "Market complaint: discoloration reported by pharmacy"],
    "OOS": ["Out-of-specification dissolution result at release", "Assay OOS on stability pull",
            "Unspecified degradation product above limit"],
    "Batch rejection": ["Batch rejected at QA release: failed dissolution", "Batch rejected: container closure integrity failure",
                        "Batch rejected: foreign particulate"],
    "FDA 483": ["FDA Form 483 issued: data integrity observations", "FDA Form 483 issued: cleaning validation gaps",
                "FDA Form 483 issued: inadequate investigation of OOS results"],
}
