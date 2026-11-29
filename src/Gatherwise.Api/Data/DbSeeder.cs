using Gatherwise.Api.Models;

namespace Gatherwise.Api.Data;

/// <summary>Creates demo users, events and bookings on an empty database.</summary>
public static class DbSeeder
{
    public static void Seed(AppDbContext db)
    {
        if (db.Users.Any()) return;

        var admin = NewUser("Super Admin", "admin@gatherwise.com", "Admin@123", Roles.SuperAdmin);
        var organiser = NewUser("Olivia Organiser", "organiser@gatherwise.com", "Org@123", Roles.Organiser);
        var p1 = NewUser("Pooja Participant", "participant@gatherwise.com", "Part@123", Roles.Participant);
        var p2 = NewUser("Rahul Sharma", "rahul@gatherwise.com", "Part@123", Roles.Participant);
        db.Users.AddRange(admin, organiser, p1, p2);
        db.SaveChanges();

        var now = DateTime.UtcNow;
        var events = new[]
        {
            NewEvent("Azure DevOps Workshop", "Hands-on workshop covering CI/CD with GitHub Actions and Azure App Service.",
                "Hall A, Bengaluru", now.AddDays(10), 3, 50, EventStatus.Published, organiser.Id),
            NewEvent(".NET Career Meetup", "Networking meetup with industry mentors. Very limited seats!",
                "Innovation Lab, Pune", now.AddDays(14), 3, 2, EventStatus.Published, organiser.Id),
            NewEvent("Cloud Summit 2027", "Full-day summit with keynotes and breakout sessions.",
                "Convention Centre, Mumbai", now.AddDays(45), 8, 200, EventStatus.Published, organiser.Id),
            NewEvent("Hackathon Planning Session", "Draft event: not yet visible to participants.",
                "Online (Teams)", now.AddDays(30), 2, 30, EventStatus.Draft, organiser.Id),
        };
        db.Events.AddRange(events);
        db.SaveChanges();

        db.Bookings.AddRange(
            new Booking { EventId = events[0].Id, UserId = p1.Id },
            new Booking { EventId = events[1].Id, UserId = p2.Id },
            new Booking { EventId = events[2].Id, UserId = p1.Id },
            new Booking { EventId = events[2].Id, UserId = p2.Id });
        db.SaveChanges();
    }

    private static User NewUser(string name, string email, string password, string role) => new()
    {
        Name = name,
        Email = email,
        PasswordHash = BCrypt.Net.BCrypt.HashPassword(password),
        Role = role
    };

    private static Event NewEvent(string title, string description, string venue, DateTime start,
        int hours, int capacity, EventStatus status, int organiserId) => new()
    {
        Title = title,
        Description = description,
        Venue = venue,
        StartDate = start,
        EndDate = start.AddHours(hours),
        Capacity = capacity,
        Status = status,
        OrganiserId = organiserId
    };
}
