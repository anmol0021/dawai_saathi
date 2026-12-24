// Builds data/medicineCatalog.json — SAMPLE data of common Indian medicines for fuzzy name matching.
// Columns: generic | brands (;) | Hindi name | form | strengths (;) | class
const rows = `
Metformin|Glycomet;Glyciphage;Gluconorm;Obimet|मेटफॉर्मिन|tablet|500 mg;850 mg;1000 mg|antidiabetic
Glimepiride|Amaryl;Glimy;Glimestar|ग्लिमेपिराइड|tablet|1 mg;2 mg|antidiabetic
Gliclazide|Diamicron;Glizid|ग्लिक्लाज़ाइड|tablet|40 mg;80 mg;60 mg MR|antidiabetic
Glipizide|Glynase|ग्लिपिज़ाइड|tablet|5 mg|antidiabetic
Sitagliptin|Januvia;Istavel;Zita|सिटाग्लिप्टिन|tablet|50 mg;100 mg|antidiabetic
Vildagliptin|Galvus;Jalra|विल्डाग्लिप्टिन|tablet|50 mg|antidiabetic
Teneligliptin|Tenepride;Teneza;Dynaglipt|टेनेलिग्लिप्टिन|tablet|20 mg|antidiabetic
Voglibose|Voglib;Volix|वोग्लिबोस|tablet|0.2 mg;0.3 mg|antidiabetic
Pioglitazone|Pioz;Pioglit|पायोग्लिटाज़ोन|tablet|15 mg;30 mg|antidiabetic
Dapagliflozin|Forxiga;Oxra|डापाग्लिफ्लोज़िन|tablet|10 mg|antidiabetic
Empagliflozin|Jardiance|एम्पाग्लिफ्लोज़िन|tablet|10 mg;25 mg|antidiabetic
Insulin glargine|Lantus;Basalog;Glaritus|इंसुलिन|injection|100 IU/ml|insulin
Human insulin|Huminsulin;Actrapid;Insugen|इंसुलिन|injection|40 IU/ml;100 IU/ml|insulin
Amlodipine|Amlong;Stamlo;Amlokind;Amlopres|एम्लोडिपिन|tablet|2.5 mg;5 mg;10 mg|antihypertensive
Cilnidipine|Cilacar;Cinod|सिल्निडिपिन|tablet|10 mg|antihypertensive
Telmisartan|Telma;Telmikind;Telsartan;Telvas|टेल्मिसार्टन|tablet|20 mg;40 mg;80 mg|antihypertensive
Telmisartan + Hydrochlorothiazide|Telma-H;Telvas-H;Telmikind-H|टेल्मिसार्टन एच|tablet|40 mg + 12.5 mg|antihypertensive
Losartan|Losar;Repace;Covance|लोसार्टन|tablet|25 mg;50 mg|antihypertensive
Olmesartan|Olmezest;Olsar|ओल्मेसार्टन|tablet|20 mg;40 mg|antihypertensive
Ramipril|Cardace;Ramistar|रैमिप्रिल|capsule|2.5 mg;5 mg|antihypertensive
Enalapril|Envas|एनालाप्रिल|tablet|5 mg;10 mg|antihypertensive
Atenolol|Aten;Tenormin|एटेनोलोल|tablet|25 mg;50 mg|antihypertensive
Metoprolol|Metolar;Met XL;Seloken|मेटोप्रोलोल|tablet|25 mg;50 mg|antihypertensive
Bisoprolol|Concor|बिसोप्रोलोल|tablet|2.5 mg;5 mg|antihypertensive
Nebivolol|Nebicard;Nebistar|नेबिवोलोल|tablet|2.5 mg;5 mg|antihypertensive
Carvedilol|Carca;Cardivas|कार्वेडिलोल|tablet|3.125 mg;6.25 mg;12.5 mg|antihypertensive
Hydrochlorothiazide|Aquazide|हाइड्रोक्लोरोथियाज़ाइड|tablet|12.5 mg;25 mg|diuretic
Chlorthalidone|Thalizide;CTD|क्लोरथैलिडोन|tablet|6.25 mg;12.5 mg|diuretic
Furosemide|Lasix;Frusemide|फ्यूरोसेमाइड|tablet|40 mg|diuretic
Torsemide|Dytor;Tide|टॉर्सेमाइड|tablet|10 mg;20 mg|diuretic
Spironolactone|Aldactone|स्पिरोनोलैक्टोन|tablet|25 mg;50 mg|diuretic
Atorvastatin|Atorva;Lipitor;Storvas;Atocor|एटोरवास्टेटिन|tablet|10 mg;20 mg;40 mg|statin
Rosuvastatin|Rosuvas;Crestor;Rozavel|रोसुवास्टेटिन|tablet|5 mg;10 mg;20 mg|statin
Aspirin|Ecosprin;Disprin|एस्पिरिन|tablet|75 mg;150 mg;325 mg|antiplatelet
Clopidogrel|Clopilet;Plavix;Deplatt|क्लोपिडोग्रेल|tablet|75 mg|antiplatelet
Warfarin|Warf;Uniwarfin|वारफेरिन|tablet|1 mg;2 mg;5 mg|anticoagulant
Isosorbide mononitrate|Monotrate|आइसोसोर्बाइड|tablet|10 mg;20 mg;30 mg|antianginal
Digoxin|Lanoxin|डिगॉक्सिन|tablet|0.25 mg|cardiac
Levothyroxine|Thyronorm;Eltroxin;Thyrox|थायरोक्सिन|tablet|25 mcg;50 mcg;75 mcg;100 mcg|thyroid
Paracetamol|Dolo;Crocin;Calpol;Pacimol|पैरासिटामोल|tablet|500 mg;650 mg|analgesic
Ibuprofen|Brufen;Ibugesic|आइबुप्रोफेन|tablet|200 mg;400 mg|analgesic
Ibuprofen + Paracetamol|Combiflam|कॉम्बिफ्लेम|tablet|400 mg + 325 mg|analgesic
Diclofenac|Voveran;Dynapar|डाइक्लोफेनाक|tablet|50 mg;75 mg|analgesic
Aceclofenac|Zerodol;Hifenac|एसिक्लोफेनाक|tablet|100 mg|analgesic
Pantoprazole|Pan;Pantocid;Pantop|पैंटोप्राज़ोल|tablet|20 mg;40 mg|antacid
Omeprazole|Omez|ओमेप्राज़ोल|capsule|20 mg|antacid
Rabeprazole|Rablet;Razo;Happi|रैबेप्राज़ोल|tablet|20 mg|antacid
Esomeprazole|Nexpro;Esoz|एसोमेप्राज़ोल|tablet|20 mg;40 mg|antacid
Famotidine|Famocid|फैमोटिडिन|tablet|20 mg;40 mg|antacid
Domperidone|Domstal|डोम्पेरिडोन|tablet|10 mg|antiemetic
Ondansetron|Emeset;Vomikind|ओन्डांसेट्रॉन|tablet|4 mg;8 mg|antiemetic
Cetirizine|Cetzine;Okacet|सेटिरिज़िन|tablet|10 mg|antiallergic
Levocetirizine|Levocet;Xyzal|लेवोसेटिरिज़िन|tablet|5 mg|antiallergic
Fexofenadine|Allegra|फेक्सोफेनाडिन|tablet|120 mg;180 mg|antiallergic
Montelukast|Montair;Montek|मॉन्टेलुकास्ट|tablet|10 mg|antiallergic
Amoxicillin|Mox;Novamox|एमोक्सिसिलिन|capsule|250 mg;500 mg|antibiotic
Amoxicillin + Clavulanic acid|Augmentin;Moxikind-CV;Clavam|एमोक्सिसिलिन क्लैवुलानेट|tablet|625 mg|antibiotic
Azithromycin|Azithral;Azee|एज़िथ्रोमाइसिन|tablet|250 mg;500 mg|antibiotic
Ciprofloxacin|Ciplox;Cifran|सिप्रोफ्लोक्सासिन|tablet|250 mg;500 mg|antibiotic
Ofloxacin|Zenflox;Oflox|ओफ्लोक्सासिन|tablet|200 mg;400 mg|antibiotic
Levofloxacin|Levoflox;Glevo|लेवोफ्लोक्सासिन|tablet|500 mg;750 mg|antibiotic
Cefixime|Taxim-O;Zifi|सेफिक्सिम|tablet|200 mg|antibiotic
Cefuroxime|Ceftum|सेफ्यूरोक्सिम|tablet|250 mg;500 mg|antibiotic
Doxycycline|Doxy-1;Doxt|डॉक्सीसाइक्लिन|capsule|100 mg|antibiotic
Metronidazole|Flagyl;Metrogyl|मेट्रोनिडाज़ोल|tablet|200 mg;400 mg|antibiotic
Nitrofurantoin|Martifur;Niftran|नाइट्रोफ्यूरेंटोइन|capsule|100 mg|antibiotic
Albendazole|Zentel|एल्बेंडाज़ोल|tablet|400 mg|anthelmintic
Cholecalciferol (Vitamin D3)|Uprise-D3;Calcirol;D-Rise|विटामिन डी3|capsule|60000 IU|vitamin
Calcium + Vitamin D3|Shelcal;Calcimax;CCM|कैल्शियम|tablet|500 mg|vitamin
Methylcobalamin|Nurokind;Methycobal|मिथाइलकोबालामिन|tablet|500 mcg;1500 mcg|vitamin
Folic acid|Folvite|फोलिक एसिड|tablet|5 mg|vitamin
Ferrous ascorbate|Orofer;Livogen|आयरन|tablet|100 mg|vitamin
Vitamin B complex|Becosules;Neurobion Forte|विटामिन बी|capsule||vitamin
Alprazolam|Alprax;Restyl|अल्प्राज़ोलम|tablet|0.25 mg;0.5 mg|psychiatric
Clonazepam|Clonotril;Rivotril|क्लोनाज़ेपम|tablet|0.25 mg;0.5 mg|psychiatric
Amitriptyline|Tryptomer|एमिट्रिप्टिलिन|tablet|10 mg;25 mg|psychiatric
Sertraline|Serta;Daxid|सर्ट्रालिन|tablet|25 mg;50 mg|psychiatric
Escitalopram|Nexito;Cipralex|एस्सिटालोप्राम|tablet|5 mg;10 mg|psychiatric
Gabapentin|Gabapin|गैबापेंटिन|tablet|100 mg;300 mg|neuro
Pregabalin|Pregeb;Lyrica|प्रीगैबलिन|capsule|75 mg;150 mg|neuro
Donepezil|Donep;Aricep|डोनेपेज़िल|tablet|5 mg;10 mg|neuro
Levodopa + Carbidopa|Syndopa;Tidomet|लिवोडोपा|tablet|100 mg + 10 mg;250 mg + 25 mg|neuro
Tamsulosin|Urimax;Veltam|टैम्सुलोसिन|capsule|0.4 mg|urology
Finasteride|Finast;Finpecia|फिनास्टेराइड|tablet|5 mg|urology
Prednisolone|Wysolone;Omnacortil|प्रेडनिसोलोन|tablet|5 mg;10 mg;20 mg|steroid
Methylprednisolone|Medrol|मिथाइलप्रेडनिसोलोन|tablet|4 mg;8 mg;16 mg|steroid
Deflazacort|Defcort|डेफ्लाज़ाकोर्ट|tablet|6 mg;12 mg|steroid
Salbutamol inhaler|Asthalin|सालबुटामोल|inhaler|100 mcg|respiratory
Etofylline + Theophylline|Deriphyllin|डेरिफाइलिन|tablet|77 mg + 23 mg;150 mg|respiratory
Budesonide + Formoterol inhaler|Foracort|फोराकोर्ट|inhaler|200 mcg + 6 mcg|respiratory
Allopurinol|Zyloric|एलोप्यूरिनॉल|tablet|100 mg;300 mg|gout
Febuxostat|Febustat;Zurig|फेबुक्सोस्टैट|tablet|40 mg;80 mg|gout
Hydroxychloroquine|HCQS|हाइड्रोक्सीक्लोरोक्वीन|tablet|200 mg;400 mg|rheumatology
Lactulose|Duphalac|लैक्टुलोज़|syrup|10 g/15 ml|laxative
Oral rehydration salts|Electral|ओआरएस|other||electrolyte
Carboxymethylcellulose eye drops|Refresh Tears|आई ड्रॉप|drops|0.5%|eye
Moxifloxacin eye drops|Vigamox;Moxicip|मोक्सीफ्लोक्सासिन आई ड्रॉप|drops|0.5%|antibiotic
Timolol eye drops|Iotim;Glucomol|टिमोलोल आई ड्रॉप|drops|0.5%|eye
`.trim().split("\n");

const items = rows.map((r) => {
  const [generic, brands, name_hi, form, strengths, cls] = r.split("|");
  return {
    generic,
    brands: brands.split(";").filter(Boolean),
    name_hi,
    form,
    strengths: strengths.split(";").filter(Boolean),
    class: cls,
  };
});
const out = {
  is_sample_data: true,
  note: "SAMPLE catalogue of common medicines sold in India, used only to fuzzy-match names read by AI. Not a drug database; no doses or advice.",
  items,
};
(await import("node:fs")).writeFileSync("data/medicineCatalog.json", JSON.stringify(out, null, 1) + "\n");
console.log(items.length, "items");
