// Made-up sample data, used only when the app has no data of its own yet.
// No real accounts or report numbers belong in this file.
window.SAMPLE_DATA = {
  accounts: [
    { id: "s1", name: "Harbor View Tavern", custId: "100001", premise: "ON" },
    { id: "s2", name: "Maple Street Bistro", custId: "100002", premise: "ON" },
    { id: "s3", name: "The Copper Kettle", custId: "100003", premise: "ON" },
    { id: "s4", name: "Riverside Wine & Spirits", custId: "100004", premise: "OFF" },
    { id: "s5", name: "Corner Package Store", custId: "100005", premise: "OFF" }
  ],
  goals: [
    { id: "sg1", name: "Northstar Vodka", premise: "ON", code: "AS", start: "2026-10", end: "2026-12", rule: "1 bottle", mustMake: true },
    { id: "sg2", name: "Northstar Vodka", premise: "OFF", code: "AS", start: "2026-10", end: "2026-12", rule: "", mustMake: true },
    { id: "sg3", name: "Blue Agave Tequila", premise: "ON", code: "NAS", start: "2026-11", end: "2027-01", rule: "1 bottle", mustMake: false },
    { id: "sg4", name: "Old Mill Bourbon", premise: "OFF", code: "P", start: "2026-01", end: "2026-12", rule: "3 bottles", mustMake: false },
    { id: "sg5", name: "Hillside Lager", premise: "ANY", code: "AS", start: "2026-08", end: "2026-12", rule: "1 case", mustMake: false }
  ],
  status: {}
};
