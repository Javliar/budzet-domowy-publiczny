-- Twój budżet v5.2: pełniejsze odwzorowanie arkusza XTB Closed Positions.
ALTER TABLE "XtbClosedPosition" ADD COLUMN "rawType" TEXT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "stopLossMinor" BIGINT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "takeProfitMinor" BIGINT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "marginMinor" BIGINT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "swapMinor" BIGINT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "rolloverMinor" BIGINT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "openConversionRate" TEXT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "closeConversionRate" TEXT;
ALTER TABLE "XtbClosedPosition" ADD COLUMN "closeOrigin" TEXT;
