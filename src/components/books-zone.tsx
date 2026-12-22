import { createContext, useContext } from "react";
import { dateToday } from "@/lib/books";

/** The active organisation's time zone, so "today" in Books is the organisation's date. */
export const BooksZone = createContext("Africa/Kampala");
export const useBooksToday = () => dateToday(useContext(BooksZone));
