# All PlantUML sources

Each block is standalone. Paste only one complete block into the renderer.

## SD01 - Account Management

```plantuml
@startuml SD01_Account_Management

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD01 | Account Management
caption US01 | FR01-FR03
actor "User / Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA
note over A, UI: Registration is available to Users; Operators use assigned accounts.

opt New User registration
 A -> UI: Submit registration information
 UI -> S: Register a User account
 alt Valid registration data
  S -> D: Create User account
  D --> S: Account created
  S --> UI: Return to sign-in
 else Invalid registration data
  S --> UI: Required corrections; no account created
 end
 UI --> A: Show registration result
end
loop Sign-in attempts until successful or abandoned
 A -> UI: Enter credentials
 UI -> S: Authenticate credentials
 S -> D: Read assigned account and role
 D --> S: Account information
 alt Invalid credentials
  S --> UI: Reject sign-in; allow retry
 else Valid credentials
  S -> S: Establish session with assigned role
  S --> UI: Enable role-permitted functions
 end
 UI --> A: Show sign-in result
end
opt Account page opened after sign-in
 A -> UI: View account
 UI -> S: Get permitted account information
 S -> D: Read current account
 D --> S: Account information
 S --> UI: Account information
 UI --> A: Display account
 opt Actor submits changes
  A -> UI: Submit account changes
  UI -> S: Validate role and permitted fields
  alt Authorized and valid
   S -> D: Save permitted changes
   D --> S: Saved
   S --> UI: Updated account
  else Invalid or outside assigned role
   S --> UI: Deny change; show corrections or restriction
  end
  UI --> A: Display result
 end
end
opt Actor signs out
 A -> UI: Sign out
 UI -> S: End session
 S --> UI: Session ended
 UI --> A: Show sign-in page
end
@enduml
```

## SD02 - Hub Discovery and Journey Planning

```plantuml
@startuml SD02_Hub_Discovery_and_Journey_Planning

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD02 | Hub Discovery and Journey Planning
caption US02 + US03 | FR04-FR08
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA
note over A, UI: User can access search and provide journey inputs; searching does not reserve resources.

opt User searches Hubs and resources (US02)
 A -> UI: Enter location and required services
 UI -> S: Search Hubs and resource status
 S -> D: Query operating status and availability
 D --> S: Matching Hubs and resources
 S --> UI: Results, including an empty result if none match
 UI --> A: Show Hub status, vehicles, parking and chargers
 opt User selects a Hub and filters vehicles
  A -> UI: Filter by type, battery or estimated range
  UI -> S: Find suitable vehicles
  S -> D: Query available vehicles
  D --> S: Matching vehicles or empty result
  S --> UI: Vehicle, battery and range results
  UI --> A: Display results; allow criteria revision
 end
end
opt User plans a journey (US03; discovery is not required)
 loop Until a plan is selected or planning is abandoned
  A -> UI: Enter or revise origin, destination and vehicle data
  UI -> S: Estimate journey and check services
  S -> D: Read relevant Hub services and resources
  D --> S: Current availability and battery data
  S -> S: Estimate distance, duration and energy
  alt Feasible plan exists
   S --> UI: Feasible routes and service stops with estimates
   UI --> A: Show routes
   A -> UI: Select a route or revise journey
   UI --> A: Display selected plan, or continue revision
  else Resource unavailable or unsuitable
   S -> S: Search feasible alternative vehicles or Hubs
   S --> UI: Alternatives, or limiting condition if none
   UI --> A: Choose an alternative or revise trip
  end
 end
end
@enduml
```

## SD03 - Booking History and Cancellation

```plantuml
@startuml SD03_Booking_History_and_Cancellation

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD03 | Booking History and Cancellation
caption US04 | FR09-FR10
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

A -> UI: Open bookings and service history
UI -> S: List owned current and previous reservations
S -> D: Read owned reservations and statuses
D --> S: Reservation list
S --> UI: Details and current statuses
UI --> A: Display history
opt User selects a reservation
 A -> UI: View reservation details
 UI --> A: Show details and cancellation option if eligible
 opt User confirms cancellation
  A -> UI: Confirm cancellation
  UI -> S: Cancel selected owned reservation
  S -> D: Recheck unused status and eligibility
  D --> S: Current status and resource commitments
  alt Still eligible and unused
   S -> D: Mark cancelled and release associated holds together
   D --> S: Cancellation saved
   S -> S: Generate booking-change notification (US06)
   S --> UI: Cancellation confirmation
  else Used or otherwise ineligible
   S --> UI: Explain restriction and current status
  end
  UI --> A: Display result
 end
end
@enduml
```

## SD04 - Report and Track Incident

```plantuml
@startuml SD04_Report_and_Track_Incident

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD04 | Report and Track Incident
caption US05 | FR11-FR12
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

alt Submit a new incident
 loop Until report is valid or User exits
  A -> UI: Identify affected resource; submit description
  UI -> S: Validate report
  alt Incomplete or invalid information
   S --> UI: Identify fields to correct
   UI --> A: Show corrections
  else Valid information
   S -> D: Record incident and initial status
   D --> S: Incident reference and status
   S --> UI: Report accepted
   UI --> A: Show reference and status
  end
 end
else Track an existing owned report
 A -> UI: Select report from incident history
end
opt User opens a submitted report
 A -> UI: View incident progress
 UI -> S: Read incident owned by this User
 S -> D: Get status and recorded outcome
 D --> S: Status and outcome when available
 S --> UI: Incident details
 UI --> A: Display progress and outcome
end
@enduml
```

## SD05 - Personal Notifications

```plantuml
@startuml SD05_Personal_Notifications

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD05 | Personal Notifications
caption US06 | FR13-FR14
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

opt Relevant service event occurs (independent background trigger)
 S -> S: Generate notification for affected User
 S -> D: Store service confirmation, change, warning or incident update
 D --> S: Notification stored
end
loop Until notifications load or User exits
 A -> UI: Open or retry notification inbox
 UI -> S: List notifications addressed to this User
 S -> D: Read current and previous personal notifications
 alt Retrieval fails
  D --> S: Retrieval error
  S --> UI: Explain issue; offer retry
  UI --> A: Display error
 else Retrieval succeeds
  D --> S: Notification list
  S --> UI: Inbox contents
  alt Inbox empty
   UI --> A: Display empty inbox
  else Notifications available
   UI --> A: Display current and previous notifications
   A -> UI: Select a notification
   UI -> S: Get owned notification details
   S -> D: Read selected notification
   D --> S: Details
   S --> UI: Details
   UI --> A: Display notification details
  end
 end
end
@enduml
```

## SD06 - Reserve Vehicle

```plantuml
@startuml SD06_Reserve_Vehicle

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD06 | Reserve Vehicle
caption US07 | FR15-FR17
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Reservation Service" as S #E0F3E9
control "Resource Coordinator\n(I01)" as R #FFF0BE
database "Logical Data Store" as D #F0E6FA

A -> UI: Set immediate / scheduled pickup, Hubs and rental period
UI -> S: Find eligible vehicles for requested interval
S -> D: Check vehicle, battery and return-Hub eligibility
D --> S: Eligible options or limiting condition
alt No suitable option
 S --> UI: Explain conflict; allow request revision
 UI --> A: Show issue
else Suitable option exists
 S --> UI: Eligible vehicles
 UI --> A: Show options
 A -> UI: Select vehicle
 UI -> S: Request pickup window and simulated quote
 S -> D: Read applicable tariff and pricing basis
 D --> S: Applicable terms
 S --> UI: Pickup window and estimated simulated cost
 UI --> A: Review quotation
 opt User confirms quoted terms
  A -> UI: Confirm reservation
  UI -> S: Confirm selected vehicle and accepted quotation
  S -> S: Recheck current quotation terms
  alt Terms changed
   S --> UI: Revised estimate; require new User confirmation
   UI --> A: Review and confirm revised estimate before retry
  else Quotation remains valid
   ref over S, R: I01 - recheck and hold the full required resource package
   alt Full package held
    S -> D: Save booking, holds and accepted pricing terms
    D --> S: Booking confirmed
    S -> S: Generate service confirmation (US06)
    S --> UI: Booking reference and confirmed terms
   else Conflict at confirmation
    R --> S: Conflict; release all new holds; preserve existing commitments
    S --> UI: Explain issue; allow revision
   end
   UI --> A: Display result
  end
 end
end
@enduml
```

## SD07 - Pick Up Vehicle

```plantuml
@startuml SD07_Pick_Up_Vehicle

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD07 | Pick Up Vehicle
caption US08 | FR18-FR19
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA
note over A, UI: User has a reservation awaiting pickup; leaving before confirmation does not activate it.

A -> UI: Open reservation and request pickup
UI -> S: Check reservation, designated Hub, vehicle and pickup window
S -> D: Read reservation and current resource status
D --> S: Current pickup eligibility
alt Invalid Hub, window, vehicle or reservation
 S --> UI: Explain issue; block activation
 UI --> A: Show rejection
else Eligible for pickup
 S --> UI: Request pickup confirmation
 UI --> A: Show reserved vehicle and pickup details
 opt User confirms pickup before exiting
  A -> UI: Confirm pickup
  UI -> S: Complete pickup
  S -> D: Revalidate and record pickup; activate rental; mark vehicle in use
  alt Still valid
   D --> S: Active rental and return details
   S --> UI: Pickup completed
  else Eligibility changed
   D --> S: Validation failure; no activation
   S --> UI: Explain issue; block activation
  end
  UI --> A: Show result
 end
end
@enduml
```

## SD08 - Extend Active Rental

```plantuml
@startuml SD08_Extend_Active_Rental

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD08 | Extend Active Rental
caption US09 | FR20-FR21 (optional use case)
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Reservation Service" as S #E0F3E9
control "Resource Coordinator\n(I01)" as R #FFF0BE
database "Logical Data Store" as D #F0E6FA
note over A, UI: User has an active rental eligible for extension; US09 is optional in the use-case detail.

A -> UI: Select active rental and new end time
UI -> S: Check additional period and quote extension
S -> D: Read availability, commitments and pricing basis
D --> S: Availability and cost inputs
alt Additional period conflicts
 S --> UI: Decline extension; keep current rental terms
 UI --> A: Choose another end time
else Extension initially feasible
 S --> UI: Additional simulated cost
 UI --> A: Review extension quote
 opt User accepts the quote
  A -> UI: Confirm extension
  UI -> S: Confirm additional period and cost
  ref over S, R: I01 - recheck and hold only the additional resources
  alt Additional resources held
   S -> D: Update end time and accepted extension pricing
   D --> S: Extension saved
   S -> S: Generate booking-change notification (US06)
   S --> UI: Updated rental terms
  else Conflict
   R --> S: Release new holds; preserve original commitments
   S --> UI: Decline extension; original rental remains unchanged
  end
  UI --> A: Display result
 end
end
@enduml
```

## SD09 - Return Vehicle

```plantuml
@startuml SD09_Return_Vehicle

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD09 | Return Vehicle
caption US10 | FR22-FR23
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

A -> UI: Select active rental and eligible return Hub
UI -> S: Check return-Hub eligibility and required parking
S -> D: Read rental terms, Hub status and capacity
D --> S: Return eligibility
alt Hub ineligible or parking unavailable
 S --> UI: Explain issue; keep rental active
 UI --> A: Choose another permitted Hub or retry
else Return initially feasible
 S --> UI: Return details for confirmation
 UI --> A: Confirm return at selected Hub
 A -> UI: Submit return confirmation
 UI -> S: Validate return and required capacity again
 S -> D: Validate and close rental; update vehicle and Hub resources
 alt Return valid
  D --> S: Completion record and accepted pricing terms
  S -> S: Calculate final simulated charge under accepted terms
  S --> UI: Completed rental and final charge
 else Return cannot be validated
  D --> S: Validation failure; rental remains active
  S --> UI: Explain issue; keep rental active
 end
 UI --> A: Show return result
end
@enduml
```

## SD10 - Reserve Parking

```plantuml
@startuml SD10_Reserve_Parking

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD10 | Reserve Parking
caption US11 | FR24-FR25
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Reservation Service" as S #E0F3E9
control "Resource Coordinator\n(I01)" as R #FFF0BE
database "Logical Data Store" as D #F0E6FA

loop Until reservation succeeds or User exits
 A -> UI: Enter vehicle, Hub and full parking interval
 UI -> S: Check capacity for the full interval
 S -> D: Read parking availability and overlapping commitments
 D --> S: Availability
 alt Parking initially available
  S --> UI: Available parking option
  UI --> A: Review option
  opt User confirms
   A -> UI: Confirm parking reservation
   UI -> S: Confirm selected interval
   ref over S, R: I01 - recheck and hold required parking capacity
   alt Full hold succeeds
    S -> D: Record confirmed parking reservation
    D --> S: Reservation reference and interval
    S --> UI: Confirmed reservation
   else Capacity conflict at confirmation (EP09)
    R --> S: Conflict; release new holds
    S --> UI: Explain conflict
   end
   UI --> A: Show result
  end
 else Capacity unavailable (EP09)
  S --> UI: Explain full-interval capacity conflict
  UI --> A: Revise request or ask for alternatives
 end
 opt Conflict at EP09 and User requests alternatives
  A -> UI: Request alternatives
  UI -> S: E01 - find feasible Hubs or time slots
  S -> D: Check alternatives against the same requirements
  D --> S: Feasible options or none
  S --> UI: Alternatives; no new holds
  UI --> A: Select option and recheck, dismiss, or revise criteria
 end
end
@enduml
```

## SD11 - Reserve and Track Charging

```plantuml
@startuml SD11_Reserve_and_Track_Charging

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD11 | Reserve and Track Charging
caption US12 | FR26-FR28
actor "User" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Reservation Service" as S #E0F3E9
control "Resource Coordinator\n(I01)" as R #FFF0BE
database "Logical Data Store" as D #F0E6FA

alt New charging reservation
 loop Until booked or User exits
  A -> UI: Enter vehicle, Hub and preferred interval
  UI -> S: Check charger compatibility, availability and parking
  S -> D: Read both resource calendars and vehicle compatibility
  D --> S: Feasible package or conflict
  alt Suitable charger and parking exist
   S --> UI: Suitable charging option
   UI --> A: Review option
   opt User confirms
    A -> UI: Confirm charging reservation
    UI -> S: Reserve charger and required parking together
    ref over S, R: I01 - hold both resources together, or neither
    alt Full package held
     S -> D: Record charging reservation and paired holds
     D --> S: Reservation confirmed
     S --> UI: Confirmed schedule
    else Resource conflict (EP10)
     R --> S: Release any new partial holds
     S --> UI: Explain conflict
    end
    UI --> A: Show result
   end
  else Charger or parking unavailable (EP10)
   S --> UI: Explain conflict
   UI --> A: Revise request or request alternatives
  end
  opt Conflict at EP10 and User asks for alternatives
   A -> UI: Request alternatives
   UI -> S: E01 - check other Hubs or time slots
   S --> UI: Feasible alternatives or none; no holds
   UI --> A: Select option and recheck, or dismiss
  end
 end
else Existing reservation
 A -> UI: Open owned charging reservation
end
opt User views schedule or session
 A -> UI: View charging progress
 UI -> S: Get schedule, current status and estimated completion
 S -> D: Read owned reservation and progress
 D --> S: Available information and missing fields
 S --> UI: Interval, status, ETA when available; mark missing progress
 UI --> A: Display charging details
end
@enduml
```

## SD12 - Network Dashboard and Usage Statistics

```plantuml
@startuml SD12_Network_Dashboard_and_Usage_Statistics

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD12 | Network Dashboard and Usage Statistics
caption US13 + US15 | FR29-FR30, FR33-FR34
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

alt Resource dashboard (US13)
 A -> UI: Open dashboard or follow an alert
 UI -> S: Get network overview or selected alert details
 S -> D: Read Hubs, vehicles, batteries, parking and chargers
 D --> S: Resource status, utilization, alerts and update times
 S --> UI: Overview; flag stale or missing values
 UI --> A: Display status, utilization and alerts
 opt Operator selects a Hub, resource or alert
  A -> UI: Select item
  UI -> S: Get latest item details
  S -> D: Read latest status and relevant alerts
  D --> S: Details with timestamps
  S --> UI: Details; mark stale / missing data
  UI --> A: Display details
 end
else Usage statistics (US15)
 loop Operator changes Hub or time filters
  A -> UI: Select Hub and reporting period
  UI -> S: Retrieve resource usage statistics
  S -> D: Read vehicle, parking and charging usage
  D --> S: Usage data and coverage
  alt Insufficient data
   S --> UI: Identify missing coverage
  else Sufficient data
   S --> UI: Usage statistics by Hub and period
  end
  UI --> A: Display statistics or missing coverage
  opt Demand estimate requested (FR34 optional)
   A -> UI: Request demand estimate
   UI -> S: Estimate from available or simulated usage data
   S -> S: Check input sufficiency and calculate if possible
   S --> UI: Estimate and data basis, or missing inputs
   UI --> A: Display result
  end
 end
end
@enduml
```

## SD13 - Manage Service Incidents

```plantuml
@startuml SD13_Manage_Service_Incidents

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD13 | Manage Service Incidents
caption US14 | FR31-FR32
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

A -> UI: Open reported incident
UI -> S: Get affected resources, Users and current status
S -> D: Read incident record
D --> S: Incident details
S --> UI: Incident details
UI --> A: Display incident
loop Until valid update is saved or Operator exits
 A -> UI: Classify incident; record progress or resolution outcome
 UI -> S: Validate proposed status and classification
 alt Invalid update
  S --> UI: Identify problem; request correction
 else Valid update
  S -> D: Save progress / status and outcome when available
  D --> S: Saved incident
  opt Relevant status or resolution change
   S -> S: Generate notifications for affected Users (US06)
   S -> D: Store addressed incident notifications
   D --> S: Notifications recorded
  end
  S --> UI: Saved status and outcome
 end
 UI --> A: Display result
end
@enduml
```

## SD14 - Manage Hubs and Services

```plantuml
@startuml SD14_Manage_Hubs_and_Services

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD14 | Manage Hubs and Services
caption US16 | FR35-FR36
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

A -> UI: Open selected Hub
UI -> S: Get current Hub information and services
S -> D: Read Hub details
D --> S: Current details
S --> UI: Hub details
UI --> A: Display editable information
alt Change individual service status
 A -> UI: Select Available, Restricted or Suspended
 UI -> S: Validate requested service-state change
 alt Valid and save succeeds
  S -> D: Save service state and update resource availability together
  D --> S: Updated state and affected reservations
  S --> UI: New status and affected reservations for review
 else Invalid or save failure
  S --> UI: Explain issue; retain prior service state
 end
else Edit Hub information only
 A -> UI: Submit Hub information changes
 UI -> S: Validate permitted fields and save
 alt Valid and save succeeds
  S -> D: Save Hub information
  D --> S: Updated Hub details
  S --> UI: Updated details
 else Invalid or save failure
  S --> UI: Explain issue; retain prior details
 end
end
UI --> A: Show result
note over S, D: Identifying affected reservations does not automatically cancel them.
@enduml
```

## SD15 - Configure Prototype Tariffs

```plantuml
@startuml SD15_Configure_Prototype_Tariffs

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD15 | Configure Prototype Tariffs
caption US17 | FR37-FR38 (optional)
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA

A -> UI: Select supported service and open tariffs
UI -> S: Read existing tariff versions
S -> D: Query tariffs and effective dates
D --> S: Existing tariff versions
S --> UI: Current and scheduled tariffs
UI --> A: Display tariff configuration
loop Until valid tariff is saved or Operator exits
 A -> UI: Enter prices and effective date; confirm
 UI -> S: Validate values, effective date and version conflicts
 alt Invalid values, date or conflicting version
  S --> UI: Required corrections
 else Valid tariff
  S -> D: Save tariff version and effective date
  D --> S: Saved tariff
  S --> UI: Tariff configuration saved
 end
 UI --> A: Show result
end
note over S, D: Future-dated tariffs apply only when effective.\nAccepted pricing terms remain attached to existing bookings.
opt A later quotation or charge calculation occurs
 S -> D: Read accepted pricing terms or applicable effective tariff
 D --> S: Applicable pricing basis
 S -> S: Calculate simulated cost using that basis
end
@enduml
```

## SD16 - Review Vehicle Transfers

```plantuml
@startuml SD16_Review_Vehicle_Transfers

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD16 | Review Vehicle Transfers
caption US18 | FR39-FR40
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Reservation Service" as S #E0F3E9
control "Resource Coordinator\n(I01)" as R #FFF0BE
database "Logical Data Store" as D #F0E6FA

A -> UI: Open proposed vehicle transfer
UI -> S: Read transfer details
S -> D: Get vehicles, commitments, source and destination capacity
D --> S: Current transfer context
S --> UI: Proposal and resource conditions
UI --> A: Display proposal for decision
alt Operator rejects
 A -> UI: Reject proposal
 UI -> S: Record rejection
 S -> D: Save rejection decision
 D --> S: Saved
 S --> UI: Rejected proposal
else Operator approves
 A -> UI: Approve proposal
 UI -> S: Validate approval against current conditions
 ref over S, R: I01 - recheck vehicles, commitments and destination capacity
 alt Full resource package held
  S -> D: Save approval and associated resource holds
  D --> S: Approval saved
  S --> UI: Approved proposal
 else Vehicle unavailable or destination capacity insufficient
  R --> S: Release new holds; preserve existing commitments
  S --> UI: Explain conflict; no approval recorded
 end
end
UI --> A: Display decision result
note over S, D: Approval does not imply that physical vehicle transfer has completed.
@enduml
```

## SD17 - Allocate and Adjust Charging

```plantuml
@startuml SD17_Allocate_and_Adjust_Charging

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD17 | Allocate and Adjust Charging
caption US19 | FR41-FR42
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Reservation Service" as S #E0F3E9
control "Resource Coordinator\n(I01)" as R #FFF0BE
database "Logical Data Store" as D #F0E6FA

A -> UI: Select Hub and planning interval
UI -> S: Propose charging allocations
S -> D: Read battery levels, deadlines, compatibility and commitments
D --> S: Charging requests and resource calendars
S -> S: Allocate feasible slots; keep unallocatable requests pending
S --> UI: Proposed allocations and separate pending list
UI --> A: Review proposed schedule
loop Until a valid schedule is saved or Operator exits
 A -> UI: Accept proposal or adjust allocations
 UI -> S: Identify affected reservations and potential conflicts
 S --> UI: Updated proposal, affected reservations and conflict flags
 UI --> A: Review effects
 A -> UI: Confirm proposed allocation
 UI -> S: Save confirmed schedule
 ref over S, R: I01 - recheck and hold the complete valid allocation
 alt Conflict remains or appears at confirmation
  R --> S: Conflict; release new holds; preserve existing commitments
  S --> UI: Reject update; identify affected reservations
  UI --> A: Return to schedule review
 else Allocation valid and full holds succeed
  S -> D: Save valid allocation and commitments
  D --> S: Updated schedule
  S --> UI: Saved schedule and remaining pending requests
  UI --> A: Display updated schedule
 end
end
@enduml
```

## SD18 - Manage Targeted Service Notices

```plantuml
@startuml SD18_Manage_Targeted_Service_Notices

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD18 | Manage Targeted Service Notices
caption US20 | FR43 (optional)
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
control "Notice Service" as S #E0F3E9
control "Target Scope Resolver" as T #FFF0BE
database "Notice Store" as D #F0E6FA
note over A, UI: Operator is signed in and permitted to manage service notices.

alt Withdraw an existing notice
 A -> UI: Open notice and confirm withdrawal
 UI -> S: Withdraw selected notice
 S -> D: Mark notice as Withdrawn
 D --> S: Withdrawal saved
 S --> UI: Notice removed from active notices
 UI --> A: Display withdrawal confirmation
else Create or update a notice
 opt Editing an existing notice
  A -> UI: Open existing notice
  UI -> S: Load notice for editing
  S -> D: Read content, target scope and status
  D --> S: Existing notice
  S --> UI: Editable notice
  UI --> A: Display existing values
 end
 loop Until content and target scope are valid
  A -> UI: Enter or edit content; select affected Users or Hubs
  UI -> S: Validate proposed notice
  S -> S: Validate notice content
  S -> T: Validate selected Users or Hubs
  T --> S: Target scope valid or corrections required
  alt Invalid content or target scope
   S --> UI: Identify required corrections
   UI --> A: Show errors; return to editing
  else Valid content and target scope
   S --> UI: Notice preview and selected audience
   UI --> A: Display preview for review
  end
 end
 opt Operator confirms publication
  A -> UI: Confirm publication of the reviewed notice
  UI -> S: Publish new notice or edited version
  S -> D: Save content, targets and Published status
  D --> S: Published notice saved
  S --> UI: Notice available to selected audience
  UI --> A: Display publication confirmation
 end
end
note over S, D: Active notice queries require Published status and a matching target scope.\nWithdrawal removes active visibility; it does not require deleting the record.
@enduml
```

## SD19 - Run and Compare What If Scenarios

```plantuml
@startuml SD19_Run_and_Compare_What_If_Scenarios

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD19 | Run and Compare What If Scenarios
caption US21 | FR44-FR45
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
control "Simulation Service" as S #E0F3E9
database "Operational Network\n(Read Only Here)" as D #F0E6FA
participant "Isolated Simulation\nContext" as C #FFF0BE
note over A, UI: Operator is signed in and can simulate the selected network scope.

loop Configure, correct or rerun a scenario
 A -> UI: Set scope, period, predefined events and parameters
 UI -> S: Validate scenario configuration
 alt Invalid configuration
  S --> UI: Identify invalid inputs; allow correction
  UI --> A: Display corrections
 else Configuration valid
  S -> D: Read a consistent baseline snapshot for the selected scope
  D --> S: Snapshot and available input data
  alt Missing required baseline data
   S --> UI: Identify missing data; allow correction or retry
   UI --> A: Display missing inputs
  else Required data available
   S -> C: Create isolated context with snapshot and time horizon
   C --> S: Context ready
   S --> UI: Baseline captured; scenario ready to run
   UI --> A: Show configured scenario and baseline reference
   opt Operator runs the scenario
    A -> UI: Run scenario
    UI -> S: Execute configured comparison
    S -> C: Evaluate baseline and event scenario\nfrom the same starting snapshot and time horizon
    C -> C: Apply events only to the scenario copy\nand evaluate resource / capacity outcomes
    alt Simulation run fails
     C --> S: Run failure details
     S --> UI: Identify issue; allow correction or retry
     UI --> A: Display failure
    else Simulation succeeds
     C --> S: Baseline and scenario outcomes
     S -> S: Compare availability and service capacity\nand generate rule-based recommendations
     S -> C: Save comparison and recommendations in this context only
     C --> S: Simulation results stored
     S --> UI: Baseline vs scenario results and recommendations
     UI --> A: Display comparison; allow parameter adjustment and rerun
    end
   end
  end
 end
end
note over D, C: Operational network data is read only in this workflow.\nNo result or recommendation is automatically applied to live operations.
@enduml
```

## SD20 - Operate Charging Sessions

```plantuml
@startuml SD20_Operate_Charging_Sessions

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
autonumber
hide footbox
title SD20 | Operate Charging Sessions
caption US22 | FR46 (optional in FR list)
actor "Operator" as A #DCEBFA
boundary "Web Interface" as UI #DDEEFF
participant "Service" as S #E0F3E9
database "Logical Data Store" as D #F0E6FA
note over A, UI: Operator can identify the charging session and its assigned charging point.

A -> UI: Open assigned session; verify physical or simulated connection
UI -> S: Read assigned charging point and session
S -> D: Get session and charging-point status
D --> S: Current status
S --> UI: Connection and start conditions
UI --> A: Show session details
A -> UI: Confirm connection and record start
UI -> S: Validate connection and charging-point availability
alt Connection unconfirmed or point unavailable
 S --> UI: Explain issue; block charging start
 UI --> A: Display rejection
else Start conditions satisfied
 S -> D: Record start; mark session Charging; update charging point
 D --> S: Start recorded
 S --> UI: Session charging
 UI --> A: Display charging status
 alt Normal stop
  A -> UI: Record normal stop
  UI -> S: Stop session normally
  S -> D: Record end and update session / point by outcome
 else Interruption
  A -> UI: Record interruption and point condition
  UI -> S: Record interrupted session
  S -> D: Mark Interrupted; update point to current condition
 end
 D --> S: End or interruption saved
 S --> UI: Updated session and charging-point statuses
 UI --> A: Show recorded outcome
end
note over S, D: An interrupted charging point is not automatically marked Available.
@enduml
```

## AD01 - Account Management

```plantuml
@startuml AD01_Account_Management

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD01 | Account Management
caption US01 | FR01-FR03
|User / Operator|
start
if (New User registration?) then (yes)
 repeat
  :Enter registration information;
  |System|
  :Validate registration;
  if (Valid?) then (yes)
   :Create a User account;
  else (no)
   :Show required corrections;
  endif
  |User / Operator|
 repeat while (Registration needs correction?) is (yes) not (no)
endif
repeat
 :Enter credentials;
 |System|
 :Validate account and assigned role;
 if (Credentials valid?) then (yes)
  :Establish session and enable\nrole-permitted functions;
 else (no)
  :Reject sign-in;
 endif
 |User / Operator|
repeat while (Retry failed sign-in?) is (yes) not (no)
if (Signed in?) then (yes)
 :Open account page;
 |System|
 :Display permitted account information;
 |User / Operator|
 if (Submit changes?) then (yes)
  repeat
   :Enter account changes;
   |System|
   :Validate assigned role and permitted fields;
   if (Authorized and valid?) then (yes)
    :Save permitted changes;
   else (no)
    :Deny change and explain restriction or errors;
   endif
   |User / Operator|
  repeat while (Correct rejected changes?) is (yes) not (no)
 endif
 if (Sign out?) then (yes)
  |System|
  :End session;
 endif
endif
stop
@enduml
```

## AD02 - Hub Discovery and Journey Planning

```plantuml
@startuml AD02_Hub_Discovery_and_Journey_Planning

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD02 | Hub Discovery and Journey Planning
caption US02 + US03 | FR04-FR08
|User|
start
if (Search Hubs first?) then (yes)
 repeat
  :Enter location and required services;
  |System|
  :Find matching Hubs; show service status,\nvehicles, parking and chargers;
  |User|
  if (Filter vehicles at a selected Hub?) then (yes)
   :Choose type, battery or range criteria;
   |System|
   :Display matching vehicles or empty result;
  endif
  |User|
 repeat while (Revise search criteria?) is (yes) not (no)
endif
if (Plan a journey?) then (yes)
 repeat
  :Enter or revise origin, destination\nand available vehicle / battery data;
  |System|
  :Estimate distance, duration and energy;\ncheck relevant Hub services;
  if (Feasible plan exists?) then (yes)
   :Show feasible routes and service stops;
   |User|
   :Select a route or choose to revise;
   |System|
   :Display selected plan when chosen;
  else (no)
   :Suggest feasible alternative vehicles or Hubs;\notherwise identify the limiting condition;
   |User|
   :Choose an alternative, revise trip or exit;
  endif
  |User|
 repeat while (Recalculate journey?) is (yes) not (no)
endif
stop
@enduml
```

## AD03 - Vehicle Rental Lifecycle

```plantuml
@startuml AD03_Vehicle_Rental_Lifecycle

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD03 | Vehicle Rental Lifecycle
caption US04 + US07 + US08 + US09 + US10 | FR09-FR10, FR15-FR23
|User|
start
repeat
 :Choose ONE operation for this pass:\nReserve, View / Cancel, Pickup, Extend or Return;
 if (Selected operation: Reserve?) then (US07)
  :Enter pickup time, pickup / return Hubs\nand rental period; select a vehicle;
  |System|
  :Check availability, battery and return Hub;\nshow pickup window and simulated quotation;
  |User|
  if (Confirm feasible quoted terms?) then (yes)
   |System|
   :If terms changed, require renewed confirmation;\nrun I01 after current terms are accepted;
   if (Full resource package held?) then (yes)
    :Save booking and accepted pricing terms;\ngenerate confirmation;
   else (no)
    :Release new holds and show conflict;
   endif
  endif
 endif
 |User|
 if (Selected operation: View / Cancel?) then (US04)
  :Open booking and service history;
  |System|
  :Show current / previous reservations,\nservice details and statuses;
  |User|
  if (Confirm cancellation?) then (yes)
   |System|
   :Recheck ownership and unused eligibility;
   if (Eligible?) then (yes)
    :Cancel and release reserved resources;
   else (no)
    :Show restriction and current status;
   endif
  endif
 endif
 |User|
 if (Selected operation: Pickup?) then (US08)
  :Open reservation and request pickup;
  |System|
  :Validate Hub, vehicle, reservation\nand pickup window;
  |User|
  if (Eligible and pickup confirmed?) then (yes)
   |System|
   :Revalidate; if valid, record pickup, activate\nrental and mark vehicle In Use; else block start;
  endif
 endif
 |User|
 if (Selected operation: Extend?) then (US09 optional)
  :Select eligible active rental; enter new end time;
  |System|
  :Check additional availability;\nshow additional simulated cost;
  |User|
  if (Accept feasible extension quote?) then (yes)
   |System|
   :I01: recheck and hold additional resources;
   if (Successful?) then (yes)
    :Update end time and extension pricing;
   else (no)
    :Release new holds; keep original terms;
   endif
  endif
 endif
 |User|
 if (Selected operation: Return?) then (US10)
  |User|
  :Choose return Hub for active rental;
  |System|
  :Check Hub eligibility and parking capacity;
  |User|
  if (Confirm feasible return?) then (yes)
   |System|
   :Revalidate return and required capacity;
   if (Return valid?) then (yes)
    :Close rental; update vehicle / Hub resources;\nshow final charge using accepted terms;
   else (no)
    :Explain issue; keep rental active;
   endif
  endif
 endif
 |User|
repeat while (Perform another operation?) is (yes) not (no)
stop
@enduml
```

## AD04 - Incident Reporting and Management

```plantuml
@startuml AD04_Incident_Reporting_and_Management

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD04 | Incident Reporting and Management
caption US05 + US14 | FR11-FR12, FR31-FR32
|User|
start
if (Submit a new incident?) then (yes)
 repeat
  :Identify affected resource and describe issue;
  |System|
  :Validate report information;
  if (Valid?) then (yes)
   :Record report; show reference and status;
  else (no)
   :Identify fields to correct;
  endif
  |User|
 repeat while (Correct invalid report?) is (yes) not (no)
else (existing report)
 :Select an existing owned incident;
endif
|System|
if (An existing or newly saved report is selected?) then (yes)
 :Display current status and recorded outcome;
 if (Operator handles this report now?) then (yes)
  |Operator|
  :Open report and review affected resources,\nUsers and current status;
  repeat
   :Classify; record progress or resolution outcome;
   |System|
   :Validate status and classification;
   if (Valid update?) then (yes)
    :Save progress / outcome; keep open\nwhen investigation is ongoing;
    if (Relevant status or resolution change?) then (yes)
     :Generate notifications for affected Users;
    endif
    :Display saved status and outcome;
   else (no)
    :Identify update errors;
   endif
   |Operator|
  repeat while (Correct invalid update?) is (yes) not (no)
 endif
 |User|
 if (Revisit report later?) then (yes)
  |System|
  :Display latest owned report status and outcome;
 endif
endif
stop
@enduml
```

## AD05 - Personal Notifications

```plantuml
@startuml AD05_Personal_Notifications

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD05 | Personal Notifications
caption US06 | FR13-FR14
|User|
start
repeat
 :Open or retry personal notification inbox;
 |System|
 :Retrieve current and previous notifications\naddressed to this User;
 if (Retrieval successful?) then (yes)
  if (Inbox empty?) then (yes)
   :Display empty inbox;
  else (no)
   :Display notifications;
   |User|
   :Select a notification;
   |System|
   :Display owned notification details;
  endif
 else (no)
  :Explain retrieval issue and offer retry;
 endif
 |User|
repeat while (Retry failed retrieval?) is (yes) not (no)
stop
@enduml
```

## AD06 - Parking and Charging Reservations

```plantuml
@startuml AD06_Parking_and_Charging_Reservations

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD06 | Parking and Charging Reservations
caption US11 + US12 | FR24-FR28
|User|
start
if (Track existing charging reservation?) then (yes)
 :Open owned charging reservation;
else (new reservation)
 repeat
  :Choose parking or charging; enter\nvehicle, Hub and requested interval;
  |System|
  if (Charging requested?) then (US12)
   :Check charger compatibility and availability\nAND required parking for the full interval;
  else (US11)
   :Check parking capacity for the full interval;
  endif
  if (Suitable resource package exists?) then (yes)
   :Show suitable option;
   |User|
   if (Confirm option?) then (yes)
    |System|
    :I01: recheck and hold full resource package\n(charger + parking together for charging);
    if (Full package held?) then (yes)
     :Save confirmed reservation and show reference;
    else (no)
     :Release all new partial holds;\nshow conflict at EP09 / EP10;
    endif
   endif
  else (no)
   :Show conflict at EP09 / EP10;
  endif
  |User|
  if (Conflict and request alternatives?) then (yes)
   |System|
   :E01: search other Hubs / time slots\nagainst the same service requirements;
   :Show feasible options or explain none;\ndo not create holds;
   |User|
   :Select an alternative, dismiss or revise;
  endif
 repeat while (Revise or recheck an alternative?) is (yes) not (no)
endif
|User|
if (View charging schedule / progress?) then (yes)
 |System|
 :Display reserved interval, session status\nand estimated completion when available;
 :Identify any missing progress data;
endif
stop
@enduml
```

## AD07 - Network Dashboard and Usage Statistics

```plantuml
@startuml AD07_Network_Dashboard_and_Usage_Statistics

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD07 | Network Dashboard and Usage Statistics
caption US13 + US15 | FR29-FR30, FR33-FR34
|Operator|
start
repeat
 if (Monitor current resources?) then (US13)
  :Open dashboard or follow an alert;
  |System|
  :Show Hub, vehicle, battery, parking and charger\nstatus, utilization and operational alerts;
  :Mark missing / stale values and\nlast update time when available;
  |Operator|
  if (Inspect a Hub, resource or alert?) then (yes)
   :Select item;
   |System|
   :Show latest details, relevant alerts\nand data freshness;
  endif
 else (US15)
  |Operator|
  :Select Hub and reporting period;
  |System|
  :Retrieve vehicle, parking and charging usage;
  if (Sufficient data?) then (yes)
   :Show usage statistics by Hub and period;
  else (no)
   :Identify missing data coverage;
  endif
  |Operator|
  if (Request demand estimate?\nFR34 optional) then (yes)
   |System|
   :Check available or simulated usage data;
   if (Inputs sufficient?) then (yes)
    :Calculate estimate; show estimate and data basis;
   else (no)
    :Identify missing estimation inputs;
   endif
  endif
 endif
 |Operator|
repeat while (Refresh, change scope or change view?) is (yes) not (no)
stop
@enduml
```

## AD08 - Manage Hubs and Services

```plantuml
@startuml AD08_Manage_Hubs_and_Services

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD08 | Manage Hubs and Services
caption US16 | FR35-FR36
|Operator|
start
:Open Hub information and services;
if (Edit information only?) then (yes)
 :Submit permitted Hub information changes;
else (service status)
 :Select a service and choose\nAvailable, Restricted or Suspended;
endif
|System|
:Validate changes;
if (Valid and can be saved?) then (yes)
 if (Service status changed?) then (yes)
  :Save service state; update resource availability;\nidentify affected reservations;
  :Display updated status and affected bookings\nfor review; do not automatically cancel them;
 else (information only)
  :Save and display updated Hub information;
 endif
else (no)
 :Explain issue; retain prior service state / details;
endif
stop
@enduml
```

## AD09 - Configure Prototype Tariffs

```plantuml
@startuml AD09_Configure_Prototype_Tariffs

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD09 | Configure Prototype Tariffs
caption US17 | FR37-FR38 (optional)
|Operator|
start
:Select service and open tariff configuration;
repeat
 :Enter tariff values and effective date; confirm;
 |System|
 :Validate values, date and version conflicts;
 if (Valid tariff?) then (yes)
  :Save tariff version and effective date;
  if (Effective date is in the future?) then (yes)
   :Keep current applicable tariff for earlier quotations;
  endif
  :Show saved tariff;
 else (no)
  :Explain invalid value, date or version conflict;
 endif
 |Operator|
repeat while (Correct rejected tariff?) is (yes) not (no)
|System|
:For later simulated calculations, choose\nthe applicable effective tariff or accepted terms;
note right
Existing accepted pricing terms are preserved.
No real payment is required by this workflow.
end note
stop
@enduml
```

## AD10 - Review Vehicle Transfers

```plantuml
@startuml AD10_Review_Vehicle_Transfers

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD10 | Review Vehicle Transfers
caption US18 | FR39-FR40
|Operator|
start
:Open proposed transfer;
|System|
:Show vehicles, commitments, source / destination\nHubs and destination capacity;
|Operator|
if (Approve proposal?) then (yes)
 |System|
 :I01: recheck and hold required vehicles\nand destination capacity;
 if (Full package held?) then (yes)
  :Record approval and associated holds;
  :Display approved decision;
 else (no)
  :Release all new holds; preserve commitments;
  :Show conflict; do not record approval;
 endif
else (reject)
 |System|
 :Record and display rejection;
endif
note right
The decision does not represent completed
physical movement between Hubs.
end note
stop
@enduml
```

## AD11 - Charging Scheduling and Session Operations

```plantuml
@startuml AD11_Charging_Scheduling_and_Session_Operations

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD11 | Charging Scheduling and Session Operations
caption US19 + US22 | FR41-FR42, FR46
|Operator|
start
if (Allocate or adjust charging slots?) then (US19)
 :Select Hub and planning interval;
 |System|
 :Propose allocations using battery, deadlines,\ncompatibility and confirmed commitments;
 :Show unallocatable requests separately as Pending;
 repeat
  |Operator|
  :Review; accept proposal or adjust allocations;
  |System|
  :Identify affected reservations and flag conflicts;
  |Operator|
  :Confirm proposed schedule;
  |System|
  :I01: recheck and hold complete allocation;
  if (Allocation valid and full holds succeed?) then (yes)
   :Save and display updated schedule;
  else (no)
   :Reject update; release new holds;\nshow conflicts and affected reservations;
  endif
  |Operator|
 repeat while (Review rejected update again?) is (yes) not (no)
else (existing session: US22)
 :Open session and assigned point;\nverify vehicle connection;
 :Confirm connection and record start;
 |System|
 :Validate connection and point availability;
 if (Start conditions satisfied?) then (yes)
  :Record start; mark session Charging;\nupdate charging-point status;
  |Operator|
  if (Normal stop?) then (yes)
   :Record normal stop;
   |System|
   :Record end; update session and point\naccording to outcome;
  else (interruption)
   |Operator|
   :Record interruption and point condition;
   |System|
   :Mark session Interrupted;\nupdate point to its actual condition;
  endif
 else (no)
  :Explain issue; block start;
 endif
endif
stop
@enduml
```

## AD12 - Manage Targeted Service Notices

```plantuml
@startuml AD12_Manage_Targeted_Service_Notices

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD12 | Manage Targeted Service Notices
caption US20 | FR43 (optional)
|Operator|
start
:Open service notice management;
if (Withdraw an existing notice?) then (yes)
 :Select notice and confirm withdrawal;
 |System|
 :Mark notice as Withdrawn;
 :Exclude notice from active notice queries;
 :Display withdrawal confirmation;
 stop
else (no: create / update)
endif
 |Operator|
 if (Edit an existing notice?) then (yes)
  :Select an existing notice;
  |System|
  :Load current content and target scope;
 else (new notice)
  |Operator|
  :Create a new notice;
 endif
 repeat
  |Operator|
  :Enter or edit notice content;\nselect affected Users or Hubs;
  |System|
  :Validate content and target scope;
  if (Content and targets valid?) then (yes)
   :Display notice preview\nand selected audience;
  else (no)
   :Identify required corrections;
  endif
 repeat while (Corrections required?) is (yes) not (no)
 |Operator|
 if (Confirm publication?) then (yes)
  |System|
  :Save content, targets\nand Published status;
  :Make notice available\nto the selected audience;
  :Display publication confirmation;
 else (no)
  |Operator|
  :Exit without publishing the proposed changes;
 endif
 stop
@enduml
```

## AD13 - Run and Compare What If Scenarios

```plantuml
@startuml AD13_Run_and_Compare_What_If_Scenarios

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 15
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 12
skinparam ArrowColor #234E70
skinparam ArrowThickness 2
skinparam LineThickness 2
skinparam NoteBackgroundColor #FFF4CC
skinparam NoteBorderColor #B88619
skinparam NoteFontSize 13
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam sequence {
 ArrowThickness 2
 LifeLineBorderColor #496A81
 LifeLineBorderThickness 2
 ParticipantBorderColor #234E70
 ParticipantBackgroundColor #DDEEFF
 ParticipantFontStyle bold
 ParticipantPadding 18
 BoxPadding 12
 GroupBorderColor #355873
 GroupBorderThickness 2
 GroupBackgroundColor #F5F8FC
 GroupHeaderFontColor #153C58
 GroupFontStyle bold
 DividerBackgroundColor #DDEEFF
 DividerBorderColor #234E70
}
skinparam activity {
 BackgroundColor #E5F1FF
 BorderColor #234E70
 BorderThickness 2
 FontSize 15
 DiamondBackgroundColor #FFF0BE
 DiamondBorderColor #976B13
 StartColor #16756B
 EndColor #16756B
 BarColor #16756B
}
skinparam swimlane {
 BorderColor #72899B
 BorderThickness 2
 TitleBackgroundColor #E8F2FA
 TitleFontSize 16
 TitleFontStyle bold
}
skinparam maxMessageSize 250
title AD13 | Run and Compare What If Scenarios
caption US21 | FR44-FR45
|Operator|
start
repeat
 repeat
  |Operator|
  :Configure scope, period, events\nand scenario parameters;
  |System|
  :Validate configuration; if valid,\nread a consistent baseline snapshot;
  if (Valid inputs AND\nrequired data available?) then (yes)
   |Isolated Simulation|
   :Create context from snapshot\nand selected time horizon;
   |System|
   :Show baseline reference\nand readiness to run;
  else (no)
   :Identify invalid or missing inputs;
  endif
  |Operator|
 repeat while (Correct inputs or retry data retrieval?) is (yes) not (no)
 |System|
 if (Scenario ready?) then (yes)
  |Operator|
  if (Run scenario?) then (yes)
   |Isolated Simulation|
   :Evaluate baseline without injected events;
   :Evaluate event scenario from the\nsame snapshot and time horizon;
   if (Run successful?) then (yes)
    |System|
    :Compare availability and service capacity;
    :Generate rule-based recommendations;
    |Isolated Simulation|
    :Store results and recommendations\nin simulation context only;
    |System|
    :Display comparison and recommendations;
   else (no)
    |System|
    :Identify run failure; offer correction / retry;
   endif
  endif
 endif
 |Operator|
repeat while (Correct, retry or adjust and rerun?) is (yes) not (no)
stop
legend bottom
Operational network data is READ ONLY throughout this workflow.
Baseline and scenario use the same starting snapshot and time horizon.
Recommendations are displayed; no live operational change is applied.
endlegend
@enduml
```


## CD01 - Full System Domain Class Model

```plantuml
@startuml CD01_Domain_Class_Model

skinparam backgroundColor #FFFFFF
skinparam defaultFontName DejaVu Sans
skinparam defaultFontSize 14
skinparam defaultFontColor #152B42
skinparam shadowing false
skinparam roundcorner 10
skinparam ArrowColor #234E70
skinparam ArrowThickness 1.5
skinparam LineThickness 1.5
skinparam TitleFontSize 21
skinparam TitleFontColor #123B5D
skinparam class {
 BackgroundColor #EAF3FC
 BorderColor #234E70
 BorderThickness 1.5
 FontColor #152B42
 AttributeFontColor #35566F
 MethodFontColor #123B5D
}
skinparam class<<implemented>> {
 BackgroundColor #DDF2E3
 BorderColor #3A8062
}
skinparam class<<optional>> {
 BackgroundColor #FFF3D6
 BorderColor #A8791A
}
skinparam packageStyle rectangle
skinparam package {
 BackgroundColor #F7FAFD
 BorderColor #8CA8BD
 FontColor #123B5D
}
skinparam note {
 BackgroundColor #FFF4CC
 BorderColor #B88619
 FontColor #152B42
}
hide circle
hide empty members
left to right direction
title CD01 | Full System Domain Class Model
caption Covers US01-US22 and FR01-FR46 | Green: implemented classes | Orange: optional requirement concepts

package "Identity and communication" {
 abstract class Account {
  id: string
  name: string
  email: string
  phone: string
  role: AccountRole
  status: AccountStatus
 }
 class User <<implemented>> {
  preference: string
  +updateProfile(profile): User
 }
 class Operator <<specified>> {
  operatorCode: string
 }
 class Notification <<specified>> {
  id: string
  type: NotificationType
  title: string
  body: string
  createdAt: datetime
  readAt: datetime
 }
 class ServiceNotice <<optional>> {
  id: string
  title: string
  body: string
  status: NoticeStatus
  publishedAt: datetime
 }
}

package "Mobility network" {
 class MobilityHub <<implemented>> {
  id: string
  name: string
  address: string
  coordinates: GeoPoint
  status: HubStatus
  parkingCapacity: number
  chargingCapacity: number
  occupiedParking: number
  availableVehicles: number
  +filterServices(criteria): boolean
 }
 class HubService <<specified>> {
  type: ServiceType
  status: ServiceStatus
 }
 class Vehicle <<implemented>> {
  id: string
  type: VehicleType
  battery: number
  rangeKm: number
  status: VehicleStatus
  +checkSuitability(requiredRangeKm): boolean
 }
 class ParkingSpace <<specified>> {
  id: string
  status: ResourceStatus
 }
 class ChargingPoint <<specified>> {
  id: string
  connector: string
  status: ResourceStatus
 }
}

package "Journey and reservations" {
 class JourneyPlan <<specified>> {
  id: string
  origin: GeoPoint
  destination: GeoPoint
  departureAt: datetime
  selectedVehicleType: VehicleType
 }
 class RouteOption <<specified>> {
  distanceKm: number
  durationMinutes: number
  energyRequiredKwh: number
 }
 class Reservation <<implemented>> {
  id: string
  interval: TimeInterval
  status: ReservationStatus
  estimatedCost: money
  createdAt: datetime
  +confirm(): Reservation
  +cancel(): Reservation
  +expireIfUnclaimed(now): boolean
 }
 class VehicleReservation <<specified>> {
  pickupAt: datetime
  pickupHubId: string
  returnHubId: string
  +pickUp(): void
  +extend(interval): money
  +returnVehicle(): money
 }
 class ParkingReservation <<specified>> {
  spaceId: string
 }
 class ChargingReservation <<specified>> {
  chargingPointId: string
  parkingSpaceId: string
 }
 class Payment <<specified>> {
  id: string
  amount: money
  method: PaymentMethod
  status: PaymentStatus
  paidAt: datetime
  +confirmDemoPayment(): void
 }
 class Tariff <<specified>> {
  id: string
  serviceType: ServiceType
  rate: money
  unit: string
  effectiveFrom: date
  effectiveTo: date
 }
}

package "Operations and analytics" {
 class Incident <<implemented>> {
  id: string
  title: string
  priority: Priority
  status: IncidentStatus
  outcome: string
  +resolve(details): Incident
 }
 class OperationalAlert <<specified>> {
  id: string
  type: AlertType
  severity: Priority
  message: string
  status: AlertStatus
  createdAt: datetime
 }
 class VehicleTransfer <<specified>> {
  id: string
  vehicleCount: number
  status: TransferStatus
  proposedAt: datetime
  decidedAt: datetime
  +decide(approved): void
 }
 class ChargingSchedule <<specified>> {
  id: string
  period: TimeInterval
  status: ScheduleStatus
  +allocate(): void
  +adjust(): void
 }
 class ChargingAssignment <<specified>> {
  interval: TimeInterval
  priority: number
  batteryAtPlanning: number
  usageDeadline: datetime
 }
 class ChargingSession <<implemented>> {
  id: string
  interval: TimeInterval
  status: SessionStatus
  startedAt: datetime
  +start(now): ChargingSession
  +stop(now): ChargingSession
  +interrupt(chargerStatus): ChargingSession
 }
 class UsageStatistics <<specified>> {
  period: TimeInterval
  vehicleTrips: number
  parkingUsage: number
  chargingUsage: number
 }
 class DemandEstimate <<optional>> {
  period: TimeInterval
  estimatedDemand: number
  generatedAt: datetime
 }
}

package "What-if simulation" {
 class SimulationRun <<specified>> {
  id: string
  scope: string
  period: TimeInterval
  status: SimulationStatus
  createdAt: datetime
  +execute(): SimulationResult
 }
 class NetworkSnapshot <<specified>> {
  id: string
  capturedAt: datetime
  version: string
 }
 class Scenario <<specified>> {
  id: string
  type: ScenarioType
  parameters: Map
 }
 class SimulationResult <<specified>> {
  id: string
  baselineMetrics: Map
  projectedMetrics: Map
  recommendations: List
  completedAt: datetime
 }
}

Account <|-- User
Account <|-- Operator
User "1" -- "0..*" Reservation : owns
User "1" -- "0..*" Incident : reports
User "1" -- "0..*" JourneyPlan : plans
Account "1" -- "0..*" Notification : receives
Operator "0..1" -- "0..*" Incident : handles
Operator "1" -- "0..*" ServiceNotice : authors
Operator "1" -- "0..*" Tariff : configures
ServiceNotice "0..*" -- "0..*" User : targets
ServiceNotice "0..*" -- "0..*" MobilityHub : targets
ServiceNotice "0..1" --> "0..*" Notification : generates
Notification "0..*" --> "0..1" Reservation : about
Notification "0..*" --> "0..1" Incident : about

MobilityHub "1" *-- "1..*" HubService : offers
HubService "0..*" --> "0..*" Reservation : affects
MobilityHub "1" *-- "0..*" Vehicle : hosts
MobilityHub "1" *-- "0..*" ParkingSpace : contains
MobilityHub "1" *-- "0..*" ChargingPoint : contains
JourneyPlan "1" *-- "1..*" RouteOption : offers
RouteOption "0..*" --> "0..*" MobilityHub : charging stops

Reservation <|-- VehicleReservation
Reservation <|-- ParkingReservation
Reservation <|-- ChargingReservation
Reservation "0..*" --> "1" Tariff : priced by
Reservation "1" *-- "0..1" Payment : payment
VehicleReservation "0..*" --> "1" Vehicle : reserves
VehicleReservation "0..*" --> "1" MobilityHub : pickup at
VehicleReservation "0..*" --> "1" MobilityHub : return at
ParkingReservation "0..*" --> "1" ParkingSpace : reserves
ParkingReservation "0..*" --> "1" Vehicle : for
ChargingReservation "0..*" --> "1" ChargingPoint : reserves
ChargingReservation "0..*" --> "1" ParkingSpace : reserves
ChargingReservation "0..*" --> "1" Vehicle : for

Incident "0..*" --> "0..1" MobilityHub : affects
Incident "0..*" --> "0..1" Vehicle : affects
Incident "0..*" --> "0..1" ChargingPoint : affects
OperationalAlert "0..*" --> "0..1" MobilityHub : concerns
OperationalAlert "0..*" --> "0..1" Vehicle : concerns
OperationalAlert "0..*" --> "0..1" ChargingPoint : concerns
VehicleTransfer "0..*" --> "1" MobilityHub : source
VehicleTransfer "0..*" --> "1" MobilityHub : destination
VehicleTransfer "0..*" -- "1..*" Vehicle : moves
VehicleTransfer "0..*" --> "0..1" Operator : decided by
ChargingSchedule "1" *-- "0..*" ChargingAssignment : contains
ChargingAssignment "0..*" --> "1" Vehicle : schedules
ChargingAssignment "0..*" --> "1" ChargingPoint : uses
ChargingAssignment "0..*" --> "0..1" Reservation : fulfills
ChargingSession "0..*" --> "1" ChargingPoint : uses
ChargingSession "0..*" --> "1" Vehicle : charges
ChargingSession "0..*" --> "0..1" ChargingReservation : fulfills
UsageStatistics "0..*" --> "1" MobilityHub : summarizes
DemandEstimate "0..*" --> "1" MobilityHub : estimates
DemandEstimate "0..*" --> "1" UsageStatistics : based on

SimulationRun "0..*" --> "1" NetworkSnapshot : reads immutable baseline
SimulationRun "1" *-- "1..*" Scenario : evaluates
SimulationRun "1" *-- "1..*" SimulationResult : stores isolated results
Scenario "0..*" --> "1" MobilityHub : scope
SimulationResult "0..*" --> "1" Scenario : evaluates

note bottom
  The model covers all functional requirement areas: accounts and permissions (FR01-FR03),
  discovery and journeys (FR04-FR08), reservations, simulated payment and pricing (FR09-FR28),
  monitoring and operational alerts, incidents, statistics, Hub services, transfers, charging operations and notices
  (FR29-FR43), and isolated What-if scenarios (FR44-FR46).
  <<implemented>> marks JavaScript classes in src/shared/domain.js. Other classes are
  specification-level domain concepts, not claims that matching JavaScript classes exist.
  <<optional>> marks classes for optional FR34 and FR43. VehicleReservation.extend() and
  configurable Tariff effective dates represent optional FR20-FR21 and FR37-FR38.
end note
@enduml
```
