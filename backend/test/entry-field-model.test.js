const { test } = require("node:test");
const assert = require("node:assert/strict");
const fields = require("../src/booking/entry-fields");
const choices = { key: "catering", label: "Catering", required: false, type: "select", options: [
  { value: "", label: "Please choose" }, { value: "zzq", label: "CAFÉ and Coffee" }, { value: "sand", label: "Sandwiches" },
] };
test("MRBS associative, numeric, mixed and zero-prefixed source option contracts stay distinct", () => {
  const cases = [
    [[{key:"zzq",label:"Coffee"},{key:"sand",label:"Sandwiches"}], true, ["zzq","sand"]],
    [[{key:"2",label:"Coffee"},{key:"4",label:"Sandwiches"}], false, ["Coffee","Sandwiches"]],
    [[{key:"",label:"Choose"},{key:"2",label:"Coffee"},{key:"sand",label:"Sandwiches"}], false, ["Choose","Coffee","Sandwiches"]],
    [[{key:"02",label:"Coffee"},{key:"+2",label:"Sandwiches"}], true, ["02","+2"]],
    [[{key:"-2",label:"Coffee"},{key:"0",label:"Sandwiches"}], false, ["Coffee","Sandwiches"]],
    [[{key:"9223372036854775808",label:"Large"}], true, ["9223372036854775808"]],
    [[{key:"-0",label:"Minus zero"}], true, ["-0"]],
  ];
  for (const [source, associative, values] of cases) {
    const result = fields.sourceOptions(source);
    assert.equal(result.associative, associative);
    assert.deepEqual(result.options.map((option) => option.value), values);
  }
});
test("choice keys, defaults and unsupported metadata are validated without silently stripping options", () => {
  assert.deepEqual(fields.definitionsSchema.parse([choices]), [choices]);
  for (const invalid of [
    {...choices, options: [...choices.options, choices.options[1]]},
    {...choices, default:"missing"}, {...choices, type:"unknown"},
    {...choices, unsupported:true}, {...choices, type:"text"}, {...choices, options:[]},
  ]) assert.equal(fields.definitionsSchema.safeParse([invalid]).success, false);
  assert.equal(fields.definitionsSchema.safeParse([choices, choices]).success, false);
  assert.deepEqual(fields.importedDefinitions([{key:"food",label:"Food",required:false,source_options:[{key:"2",label:"Coffee"}]}])[0].options, [{value:"Coffee",label:"Coffee"}]);
});
test("labels change independently of raw storage and historical or empty choices cannot become search matches", () => {
  assert.equal(fields.display(choices,"zzq"), "CAFÉ and Coffee");
  assert.equal(fields.searchable(choices,"zzq"), "CAFÉ and Coffee");
  assert.equal(fields.searchable(choices,""), "");
  assert.equal(fields.searchable(choices,"retired"), "");
  assert.equal(fields.display(choices,"retired"), "retired");
  assert.equal(fields.display(choices,""), "Please choose");
  assert.equal(fields.display(choices,"",{report:true}), "");
  const renamed = {...choices, options: choices.options.map((option) => option.value === "zzq" ? {...option,label:"Tea and biscuits"} : option)};
  assert.equal(fields.display(renamed,"zzq"), "Tea and biscuits");
  assert.equal(fields.searchable(renamed,"zzq").toLowerCase().includes("coffee"), false);
});
test("new unknown choices fail while unchanged historical values survive an unrelated edit", () => {
  assert.match(fields.validate([choices],{catering:"retired"}), /configured value/);
  assert.equal(fields.validate([choices],{catering:"retired"},{catering:"retired"}), null);
  assert.match(fields.validate([choices],{catering:"different"},{catering:"retired"}), /configured value/);
  assert.match(fields.validate([{...choices,required:true}],{catering:""}), /required/);
  assert.equal(fields.validate([{...choices,type:"datalist"}],{catering:"Unlisted custom request"}), null);
  assert.deepEqual(fields.defaults([{...choices,default:"zzq"}],{}),{catering:"zzq"});
  assert.deepEqual(fields.defaults([{...choices,default:"zzq"}],{catering:"sand"}),{catering:"sand"});
});
