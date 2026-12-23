// Loaded into the test server: answers in place of Google and of the address directory, so tests need neither
// the internet nor real accounts. The other half, Google's page itself, is in google.ts.
const place = (housenumber, postcode) => ({ housenumber, street: "South Test Boulevard", city: "Glendale", state_code: "CA", postcode });
const dot = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const MAP = Buffer.from(dot, "base64");
function addresses(url) {
  const { pathname, searchParams } = new URL(url);
  if (pathname.endsWith("/search")) return Response.json({ results: searchParams.get("text").includes("Nowhere") ? [{ lat: 34.1, lon: -118.2 }] : [{ lat: 34.1, lon: -118.2, street: "Test" }] });
  if (pathname.endsWith("/reverse")) return Response.json({ results: [place("700", "91205"), place("702", "91205")] });
  const text = searchParams.get("text");
  if (text.includes("Broken")) return new Response("", { status: 503 });
  if (text.startsWith("999 ")) return Response.json({ results: [place(undefined, "91203")] });
  return Response.json({ results: text.includes("S Test") ? [place("1200", "91204"), place("1200", "91204")] : [] });
}

// The official ZIP of 702 differs from the one in the directory, and 999 is not known at all.
function census(url) {
  const { searchParams } = new URL(url);
  const zip = { 1200: "91204", 702: "91206" }[parseInt(searchParams.get("street"))];
  const found = zip && searchParams.has("city") ? [{ matchedAddress: `${searchParams.get("street").toUpperCase()}, GLENDALE, CA, ${zip}` }] : [];
  return Response.json({ result: { addressMatches: found } });
}

// The assistant. It "hears" three things, and invents a model on purpose: the site has to notice.
/** The operator: asks for the address, then says goodbye. "человек" asks for a person, "молчи" gets no answer. */
function operator(text) {
  const known = { name: "Боб Тестов", address: "", need: "Не холодит кондиционер", time: "" };
  const words = text.slice(text.indexOf("<conversation>"), text.indexOf("</conversation>"));
  if (words.includes("человек")) return { say: "Соединяю.", next: "transfer", known };
  if (words.includes("500 Test Ave")) return { say: "Спасибо, мы перезвоним.", next: "finish", known: { ...known, address: "500 Test Ave", time: "завтра утром" } };
  return { say: "Какой адрес?", next: "listen", known };
}

function claude(body) {
  const { model, messages, system, output_config } = JSON.parse(body);
  const content = messages[0].content;
  const photos = Array.isArray(content) ? content.filter((x) => x.type === "image" && x.source.media_type === "image/jpeg").length : 0;
  const text = Array.isArray(content) ? content.at(-1).text : content;
  if (text.includes("молчи")) return new Response("{}", { status: 529 });
  const answered = (answer) =>
    Response.json({
      id: "msg_test", type: "message", role: "assistant", model, stop_reason: "end_turn", stop_sequence: null,
      content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 },
    });
  if (text.startsWith("<conversation>")) return answered(operator(text));
  if (text.includes("<present_description>"))
    return answered({ photos: [], description: "Replaced the fan motor.\nTested the start.", description_ru: "Заменили мотор вентилятора.\nПроверили запуск.", question: "" });
  if (text.includes("<block>material</block>") && photos)
    return answered({
      photos: [{ photo: 1, what: "Пусковой конденсатор", label: "45/5 MFD 440 VAC", unclear: true }],
      title: "Not for a block", summary: "Not for a block.", summary_ru: "", missing: [], question: "Какого он производителя?",
      items: [
        { kind: "material", name: "Dual run capacitor 45/5 MFD 440 VAC", name_ru: "Двойной конденсатор", description: "Part number: ZX900", term: "", quantity: 1, price_item: null, guess: true },
        // another block: the site has to drop it
        { kind: "service", name: "Replace capacitor", name_ru: "Замена конденсатора", description: "", term: "", quantity: 1, price_item: null, guess: false },
      ],
    });
  const number = (name) => Number(text.match(new RegExp(`(\\d+)\\. \\[\\w+\\] ${name}`))?.[1]) || null;
  // the test sees here whether anything private went out
  const leaked = /\$|180|Анна|323/.test(text + system) || output_config.format.type !== "json_schema";
  const answer = {
    title: leaked ? "LEAKED" : "Condenser fan motor replacement",
    summary: "Replaced the condenser fan motor and tested the unit.", summary_ru: "Заменили мотор вентилятора конденсатора и проверили работу.",
    items: [
      { kind: "service", name: "Replace fan motor", name_ru: "Замена мотора вентилятора", description: "", quantity: null, price_item: number("Replace fan motor"), term: "", guess: false },
      { kind: "material", name: "Condenser fan motor XR14", name_ru: "Мотор вентилятора", description: "", quantity: null, price_item: null, term: "", guess: false },
      // a wrong number: it points at an item of another kind
      { kind: "material", name: "Wire nuts", name_ru: "Соединители", description: "", quantity: 4, price_item: number("Replace fan motor"), term: "", guess: false },
    ],
    missing: ["Модель мотора"], photos: [], question: "",
  };
  return answered(answer);
}

const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://maps.geoapify.com/v1/staticmap")) return new Response(MAP, { headers: { "Content-Type": "image/png" } });
  if (url.startsWith("https://api.geoapify.com/")) return addresses(url);
  if (url.startsWith("https://geocoding.geo.census.gov/")) return census(url);
  if (url.startsWith("https://api.anthropic.com/")) return claude(String(init?.body ?? (await input.text())));
  // a program that receives notices: a test listens on this port
  const hook = /^https:\/\/hook-(\d+)\.example\.com\//.exec(url);
  if (hook) return real(`http://127.0.0.1:${hook[1]}/`, init);
  if (url !== "https://oauth2.googleapis.com/token") return real(input, init);
  const body = new URLSearchParams(String(init?.body ?? (input instanceof Request ? await input.text() : "")));
  // the test code is the profile itself; the token is read without checking its signature, as it comes from Google directly
  return Response.json({
    access_token: "secret-access-token",
    token_type: "Bearer",
    expires_in: 3600,
    id_token: `e30.${body.get("code")}.x`,
  });
};
