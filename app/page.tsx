import { SpecBuilderApp } from "@/components/SpecBuilderApp";
import { DemoAccessGate } from "@/components/demo-access";

export default function HomePage() {
  return (
    <DemoAccessGate product="SpecBuilder">
      <SpecBuilderApp />
    </DemoAccessGate>
  );
}
