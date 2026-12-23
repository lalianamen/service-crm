import "server-only";
import { Document, Font, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatCents } from "@/domain/money";
import type { Snapshot } from "@/schemas/document";
import { itemKinds } from "@/schemas/job";
import fonts from "./fonts.json";
import { amountOf, day, detailOf, dueOf, factsOf, issuerLines, kindNames, PARTIAL, paymentAmount, paymentName, titleOf } from "./words";

// The font has Cyrillic letters: a customer's name may be in Russian. Inside the bundle, so the server needs no files or network.
Font.register({
  family: "Golos",
  fonts: [{ src: `data:font/ttf;base64,${fonts.regular}` }, { src: `data:font/ttf;base64,${fonts.bold}`, fontWeight: 700 }],
});
// long words stay whole instead of getting a hyphen in a strange place
Font.registerHyphenationCallback((word) => [word]);

const c = StyleSheet.create({
  page: { fontFamily: "Golos", fontSize: 10, lineHeight: 1.4, color: "#16232b", paddingHorizontal: 44, paddingTop: 44, paddingBottom: 56 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 16 },
  soft: { color: "#51646f" },
  small: { fontSize: 9, color: "#51646f" },
  bold: { fontWeight: 700 },
  rule: { borderBottomWidth: 1, borderColor: "#cfd9de" },
  totals: { width: 240, marginLeft: "auto", marginTop: 6 },
  big: { fontSize: 12, fontWeight: 700 },
  foot: { position: "absolute", bottom: 26, left: 44, right: 44, fontSize: 8, color: "#51646f", flexDirection: "row", justifyContent: "space-between" },
});
const Pair = ({ name, value, big, soft }: { name: string; value: string; big?: boolean; soft?: boolean }) => (
  <View style={[c.row, { marginTop: 2 }, ...(big ? [c.big, { borderTopWidth: 1, borderColor: "#cfd9de", paddingTop: 4, marginTop: 4 }] : []), ...(soft ? [c.small] : [])]} wrap={false}>
    <Text style={{ flex: 1 }}>{name}</Text>
    <Text>{value}</Text>
  </View>
);

function Sheet({ snapshot: s, logo }: { snapshot: Snapshot; logo: string | null }) {
  const { paid, balance } = dueOf(s);
  return (
    <Document title={titleOf(s)} author={s.issuer.name}>
      <Page size="LETTER" style={c.page}>
        <View style={c.row}>
          <View style={{ flex: 1 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- a picture of a PDF has no alt */}
            {logo && <Image src={`data:image/png;base64,${logo}`} style={{ maxHeight: 84, maxWidth: 170, objectFit: "contain", objectPosition: "left", marginBottom: 8, alignSelf: "flex-start" }} />}
            <Text style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{s.issuer.name}</Text>
            {issuerLines(s).map((line) => <Text key={line} style={c.small}>{line}</Text>)}
          </View>
          <View style={{ width: 190 }}>
            <Text style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.3, textAlign: "right" }}>{titleOf(s)}</Text>
            {factsOf(s).map(([name, value]) => <Pair key={name} name={name} value={value} soft />)}
          </View>
        </View>
        <View style={[c.row, { marginTop: 18, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#cfd9de" }]}>
          <View style={{ flex: 1 }}>
            <Text style={c.small}>{s.kind === "invoice" ? "Bill to" : "Prepared for"}</Text>
            <Text style={{ fontSize: 11, fontWeight: 700 }}>{s.customer.name}</Text>
            {[s.customer.address, s.customer.phone, s.customer.email].filter(Boolean).map((x) => <Text key={x}>{x}</Text>)}
          </View>
          {s.place ? (
            <View style={{ flex: 1 }}>
              <Text style={c.small}>Service address</Text>
              <Text>{s.place}</Text>
            </View>
          ) : null}
        </View>
        {s.title ? <Text style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.3, marginTop: 14 }}>{s.title}</Text> : null}
        {s.message ? <Text style={{ marginTop: 6 }}>{s.message}</Text> : null}
        {s.options.map((option, n) => (
          <View key={option.id} style={{ marginTop: 14 }}>
            {s.options.length > 1 && <Text style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3, marginBottom: 4 }}>{option.name || `Option ${n + 1}`}</Text>}
            {itemKinds.map((kind) => {
              const items = option.items.filter((i) => i.kind === kind);
              return items.length > 0 && (
                <View key={kind} style={{ marginBottom: 10 }}>
                  <Text style={[c.small, c.bold, c.rule, { paddingBottom: 2 }]} minPresenceAhead={30}>{kindNames[kind]}</Text>
                  {items.map((item, i) => (
                    <View key={i} style={[c.rule, { paddingVertical: 5 }]} wrap={item.description.length > 1500}>
                      <View style={c.row}>
                        <Text style={{ flex: 1, fontWeight: 700 }}>{item.name}</Text>
                        <Text>{amountOf(item)}</Text>
                      </View>
                      {detailOf(item) ? <Text style={c.small}>{detailOf(item)}</Text> : null}
                      {item.description ? <Text style={c.small}>{item.description}</Text> : null}
                      {item.children.map((child, k) => (
                        <View key={k} style={[c.row, c.small, { paddingLeft: 10 }]}>
                          <Text style={{ flex: 1 }}>{child.name}{child.quantity !== 1 ? ` × ${child.quantity}` : ""}</Text>
                          <Text>{child.total_cents ? formatCents(child.total_cents) : ""}</Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              );
            })}
            {option.partial ? <Text style={[c.small, { marginBottom: 6 }]}>{PARTIAL}</Text> : null}
            <View style={c.totals} wrap={false}>
              {option.discount > 0 || option.tax > 0 ? <Pair name="Subtotal" value={formatCents(option.subtotal)} /> : null}
              {option.discount > 0 ? <Pair name="Discount" value={`-${formatCents(option.discount)}`} /> : null}
              {option.tax > 0 ? <Pair name={`Tax (${option.tax_rate}%)`} value={formatCents(option.tax)} /> : null}
              <Pair name="Total" value={formatCents(option.total)} big />
              {s.payments.map((p, i) => <Pair key={i} name={paymentName(p)} value={paymentAmount(p)} soft />)}
              {s.kind === "invoice" && paid !== 0 ? <Pair name="Paid" value={formatCents(paid)} /> : null}
              {s.kind === "invoice" ? <Pair name="Balance due" value={formatCents(balance)} big /> : null}
            </View>
          </View>
        ))}
        {s.kind === "estimate" && s.valid_until ? <Text style={[c.small, { marginTop: 12 }]}>Prices are valid until {day(s.valid_until)}.</Text> : null}
        {s.terms ? (
          <View style={{ marginTop: 14 }}>
            <Text style={c.bold}>Terms</Text>
            <Text style={c.small}>{s.terms}</Text>
          </View>
        ) : null}
        {s.thanks ? <Text style={{ marginTop: 14 }}>{s.thanks}</Text> : null}
        {s.issuer.papers ? (
          <View style={{ marginTop: 14, paddingTop: 6, borderTopWidth: 1, borderColor: "#cfd9de" }} wrap={false}>
            <Text style={[c.small, c.bold, { fontSize: 8 }]}>License and insurance</Text>
            {s.issuer.papers.map((line, i) => <Text key={i} style={[c.small, { fontSize: 8 }]}>{line}</Text>)}
          </View>
        ) : null}
        <View style={c.foot} fixed>
          <Text>{titleOf(s)}, {s.issuer.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export const documentPdf = (snapshot: Snapshot, logo: string | null) => renderToBuffer(<Sheet snapshot={snapshot} logo={logo} />);
/** Only letters that every device and mail program accepts in a name of a file. */
export const documentName = (s: Snapshot) => `${s.kind}-${s.number}.pdf`;
export const pdfResponse = async (snapshot: Snapshot, logo: string | null) =>
  new Response(new Uint8Array(await documentPdf(snapshot, logo)), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${documentName(snapshot)}"`, "Cache-Control": "private, no-store" },
  });
